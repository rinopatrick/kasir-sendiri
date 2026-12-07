# Refund/Return Implementation Plan

Status: lane-local implementation plan, 2026-12-07. Baseline planning branch: `docs/refund-return-implementation-plan` at base `9fed219`; current schema baseline **v15**.

> **WARNING — bukan izin implementasi.** Plan ini hanya executable setelah owner secara eksplisit mengizinkan lane implementation refund/return dan orchestrator mengunci migration ordering. Jangan mulai runtime/schema/test production change hanya karena dokumen ini ada. Jangan push/merge/PR dari lane planning ini.

## Goal

Implement customer sales refund/return V1 yang anchored-to-original-sale, exact-money/quantity, reversal-only, atomic, audited, dan permission/approval-gated, tanpa pernah mengubah fakta sale, payment allocation, receivable invoice, atau payment receivable original.

## Architecture

Domain implementation tetap monolith SQLite + service-layer transaction. Boundary utama:

1. **Exact domain truth**: money integer minor scale 2/sen, quantity fixed scale 6, percent scale 6, semua integer bigint-domain dan decimal string di API/canonical JSON.
2. **Legacy compatibility projection**: sale/movement existing tetap dibaca sebagai evidence immutable legacy. Restock ditulis ke `movements` existing hanya sebagai compatibility projection bila prerequisite exact-movement telah disetujui; authoritative link tetap `sales_return_lines.inventory_movement_id` dan immutable return rows.
3. **Reversal-only doctrine**: refund adalah dokumen/alokasi/journal baru. Ia bukan update, delete, reversal, atau edit atas `payment_allocations` sale asal, receivable invoice, maupun receivable payment facts. Koreksi return hanya `sales_return_reversals` whole-document plus inverse journal/movement baru.
4. **Atomic write**: return document + lines + inventory movement + refund allocation + claim + journal + approval consume + audit berada dalam satu write transaction; verification claim journal dan CAS status juga satu transaction.
5. **Thin API/UI**: client tidak authoritative atas amount, remaining qty, eligibility, custody, session, cost, atau policy. UI hanya membentuk input dan menampilkan exact server response.

## Tech stack

TypeScript/Node SQLite existing, `node:test` integration/unit tests, React/client screens existing, permission registry/approval service existing, `postBusinessDocument` accounting core, exact utilities di `src/lib/exact-number.ts` dan `src/lib/exact-values.ts`.

## Source spec

Authority utama: `docs/design/refund-return-implementation-spec.md`.

## 1. Source authority, precedence, dan baseline aktual

Precedence bila dokumen tidak sinkron:

1. owner decision tertulis/ADR yang lebih baru;
2. `docs/design/refund-return-implementation-spec.md` untuk semantic refund;
3. `docs/design/refund-opname-implementation-sequencing-plan.md` untuk sequencing, XG gates, dan stop conditions;
4. `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` untuk control floor yang sudah accepted;
5. current schema/code v15 sebagai fakta baseline;
6. payment-attachment plan hanya untuk boundary overlap RR-G7/G8/G13; ia tidak mengaktifkan attachment refund.

Spec refund masih menyebut current-main v12/v13 di beberapa bagian, termasuk klaim bahwa customer master/receivables-core belum ada. Klaim baseline itu sudah stale. Fakta lane ini adalah schema v15: receivables migration v14 dan attachment migration v15 sudah ada. Semua pernyataan plan ini memakai v15 sebagai baseline dan tidak menurunkan invariant receivables/attachment. Bila saat eksekusi `main` sudah berubah, stop dan rebase plan.

Konsekuensi baseline v14: sale dapat mempunyai financing `customer_credit`, invoice receivable, dan payment allocation financing. Refund spec lama tidak menjawab bagaimana retur terhadap credit-financed sale berinteraksi dengan outstanding piutang, sementara potong/write-off piutang explicitly deferred. Karena refund line amount tetap server-computed full line value dan V1 tidak boleh mengubah invoice/receivable facts, semua credit-financed sale harus fail-closed sebagai `unsupported_financed_sale` sampai owner menjawab gate RR-G16.

Invariant yang tidak boleh dilanggar:

- original sale/payment/receivable facts immutable;
- refund allocation terpisah, exactly one per return V1;
- amount refund hanya server-computed dari line anchors;
- cash refund tidak boleh membuat expected drawer cash negatif;
- non-cash refund mulai sebagai liability/claim `unverified`, bukan settlement final;
- damaged line tidak restock dan tidak reversal COGS/inventory;
- verified claim blocks return reversal; cash reversal blocked setelah original session closed;
- unanchored return disabled/fail-closed V1;
- cross-location return forbidden;
- no new money/quantity `REAL` columns;
- tidak ada float/epsilon/JS `number` sebagai authority money/qty baru;
- tidak ada multi-tender/proportional reversal, deposit customer, potong/write-off piutang, purchase return, atau sale cancellation financial yang diselundupkan;
- credit-financed sale tidak direfund diam-diam selama outstanding/eligibility semantics belum owner-approved; default implementasi adalah fail-closed `unsupported_financed_sale`.

## 2. Serial vs parallel

Implementation runtime/schema/financial write **serial**. Hanya docs, adversarial review, fixture/golden design, dan UI copy/prototype non-runtime yang boleh parallel sesuai sequencing plan. Lock shared berikut dimiliki orchestrator dan tidak boleh parallel dengan lane opname/exact-money lain:

- `src/db/schema.ts`, migration modules, dan `user_version` ordering;
- posting seams (`src/posting.ts`, `src/payments.ts`, accounting journal rules);
- permission registry/approval validators;
- HTTP route registration;
- drawer close expected-cash formula.

Plan ini serial SH-0 → RR-1 → RR-8. Jangan melompat ke UI/API sebelum domain/journal primitive hijau.

## 3. Execution precondition dan stop conditions

### 3.1 Precondition sebelum runtime posting diaktifkan

RR-1/RR-2 dapat membangun schema/read model posting-disabled hanya setelah owner mengizinkan lane. Sebelum RR-4 posting end-to-end diaktifkan, semua harus benar:

- External sequencing-plan SH-1 exact-money/receivables handoff readiness terpenuhi: bigint/decimal-string round trip, exact movement/quantity posture available, approval/policy scale versioning tidak ambiguous, dan drawer formula receivables exact/tested;
- owner gates blocking untuk slice yang berjalan tertulis;
- XG-1 active-opname interaction diputus atau refund create/reversal yang dapat overlap diblokir fail-closed;
- XG-5/RR-G15 drawer accountability exact diputus atau conservative cashier-owned-only tetap disetujui owner;
- RR-G5 exact non-cash creation policy diputus atau non-cash creation tetap disabled;
- RR-G7 exact verifier/method pilot diputus atau claim verification endpoint tetap disabled;
- migration number final dikunci orchestrator.

### 3.2 Stop conditions yang wajib menghentikan implementation

Stop, jangan improvisasi, bila salah satu terjadi:

1. migration lane lain masuk sehingga nomor v16 lane-local tidak valid;
2. exact movement canonical belum tersedia tetapi production posting diminta;
3. approval/policy legacy scale ambiguous dan owner belum memilih migration/versioning;
4. active opname berinteraksi dengan refund restock tanpa XG-1;
5. akun `2300` collision atau posting rule mapping hilang/inactive;
6. drawer close formula refund/receivables tidak dapat direkonsiliasi exact;
7. attachment/bank evidence dibutuhkan sebagai proof padahal lane evidence belum aktif;
8. requirement batch/expiry/import/deposit/potong piutang/purchase-return/unanchored muncul sebagai “small addition”;
9. test menunjukkan float/epsilon/JS number menjadi authority money/qty baru;
10. owner gate pada section 8 yang berdampak pada slice sedang berjalan belum tertulis.

## 4. Lane-local migration numbering — provisional v16

> **WARNING — lane-local/non-final:** nomor berikut valid hanya di branch implementation refund/return. Orchestrator wajib renumber terhadap `main` saat integration. Lane tidak boleh merge/push/deploy dengan asumsi nomor ini final. Jika exact-money/stock-opname lane menambah migration lebih dulu, semua referensi v16 di bawah berubah tanpa mengubah semantics.

Planned files/names lane-local:

- new `src/db/refund-return-migration.ts` exporting `MIGRATION_0016` and `applyRefundReturnMigration(db)`;
- modify `src/db/schema.ts` so current lane-local `SCHEMA_VERSION = 16` and migration 16 runs after existing v15 attachment migration;
- migration additive/transactional/forward-only; tidak mengedit migration v1-v15.

Renumber instructions untuk orchestrator:

1. Sebelum merge, baca `SCHEMA_VERSION` dan migration tertinggi di `main`.
2. Jika migration tertinggi `N >= 15`, rename `MIGRATION_0016`/comments/nama test lane-local menjadi `N+1`, update `SCHEMA_VERSION = N+1`, dan append migration di urutan akhir. Rule-set ids seperti `rules-sales-return-v1` tidak perlu diubah karena semantic version, bukan migration number.
3. Jangan mengubah migration yang sudah merged. Jangan mengisi gap atau memakai nomor paralel.
4. Re-run migration rehearsal fresh v0→final dan upgrade v15/current-backup→final sebelum integration.
5. Bila `2300` sudah ada di database target, migration harus fail-closed dengan error eksplisit; jangan remap diam-diam.

## 5. Exact numeric dan valuation contract

### 5.1 Types dan wire format

- money: `MoneyMinor` branded exact value scale 2; SQLite `INTEGER` minor; JSON/canonical payload decimal integer string;
- quantity: `Quantity` scale 6; SQLite `INTEGER qty_scaled`; JSON fixed decimal string 6 fractional digits;
- percent: `PercentRate` scale 6; JSON fixed decimal string 6 fractional digits;
- unit price/unit cost legacy: canonical finite decimal text via `parseExactDecimal(storedNumber)` + `exactDecimalToString`, disimpan sebagai snapshot text; tidak dikonversi diam-diam ke minor sebelum multiplication;
- unknown JSON keys, raw JSON numbers untuk decimal, qty lebih dari 6 fractional digits, negative/zero qty, malformed scale, duplicate anchor line, atau client-supplied refund amount harus rejected.

Gunakan `src/lib/exact-values.ts` untuk branded storage/API quantity/money/percent dan `src/lib/exact-number.ts` untuk multiplication/division/round-half-up pada decimal evidence. Jangan memakai `multiplyMoneyMinorByQuantity` untuk harga legacy yang masih decimal major-unit panjang; helper itu hanya valid setelah harga canonical minor benar-benar tersedia.

### 5.2 Legacy conversion fail-closed

Original movement evidence deterministic, bukan float authority baru:

- `qty` original: `abs(parseExactDecimal(movements.qty))`; harus finite, positif, representable scale 6;
- `unitPrice`/`discountPercent`: parse canonical; quantity/percent yang tidak representable pada contract scale menghasilkan `legacy_precision_unsupported`;
- `unitCost`: simpan canonical decimal text panjang apa adanya; jangan membulatkan ke cost current atau average cost baru;
- sale invariants dicek sebelum eligible: journal sale ada, tax-none, tidak inventory-reversed legacy, change konsisten, dan allocation facts konsisten. Untuk sale v14+ dengan `total_tendered_minor`/`total_financed_minor`/`change_minor` non-null, exact columns adalah authority dan legacy REAL hanya round-trip evidence; allocation dipartisi oleh `payment_channels.creates_receivable`:
  - sum allocation monetary (`creates_receivable=0`) exact minor harus sama dengan `total_tendered_minor` dan legacy `total_paid` yang diconvert explicit;
  - sum allocation financing (`creates_receivable=1`) exact minor harus sama dengan `total_financed_minor`;
  - `change_minor` harus sama dengan `total_tendered_minor + total_financed_minor - collectible sale exact` dan konsisten dengan legacy `change_amount`;
  - linked receivable document/credit financing membuat sale ineligible sampai RR-G16, bahkan bila arithmetic konsisten.
  Untuk sale pre-v14 yang exact columns null, tidak boleh ada financing allocation/linked receivable; invariant lama `sum allocation = total_paid` dan `change = total_paid - total` berlaku setelah explicit conversion.

### 5.3 Remaining quantity dan cumulative target math

Authority internal adalah integer scaled bigint. Untuk original movement `m`:

```text
originalQtyScaled(m)      = abs(qty original) × 10^6, hanya bila representable exact
postedReturnedScaled(m)   = Σ sales_return_lines.qty_scaled untuk return anchored ke m
reversedReturnedScaled(m) = Σ qty lines yang return-nya punya sales_return_reversals row
effectiveReturnedScaled   = postedReturnedScaled - reversedReturnedScaled
remainingScaled           = originalQtyScaled - effectiveReturnedScaled
```

Karena reversal V1 whole-document, effective reversal cukup diturunkan dari existence reversal row; tidak ada per-line reversal partial. Formula refund per line:

```text
grossTarget(q)    = roundHalfUp(q × unitPrice, scale=2)
discountTarget(q) = roundHalfUp((q × unitPrice) × discountPercent / 100, scale=2)
costTarget(q)     = roundHalfUp(q × unitCost, scale=2)

grossReversal    = grossTarget(qAfter) - grossTarget(qBefore)
discountReversal = discountTarget(qAfter) - discountTarget(qBefore)
refundLine       = grossReversal - discountReversal
costReversal     = sellable ? costTarget(qAfter) - costTarget(qBefore) : 0
```

Acceptance numeric: monoton non-negative, full return exactly sama dengan original line gross/discount/cost, partial repeats tidak drift, total refund >0 atau reject `refund_amount_zero`, taxed sale reject `unsupported_taxed_sale`.

## 6. Atomicity, concurrency, idempotency, drawer doctrine

### 6.1 Create return transaction order

1. Validate wire shape and canonicalize input; build canonical idempotency payload with approval identity but never plaintext approval code.
2. `classifyPostingRequest` before preflight. Exact replay returns the stored original outcome and the service wrapper annotates `idempotentReplay=true` outside the stored result; the stored result itself must remain the original immutable response. Same key/different payload returns 409/conflict.
3. Non-replay preflight policy/authorization and `validateApprovalForConsumption` outside business transaction, following sale pattern, so denial/wrong-attempt evidence commits independently when required.
4. In `executePosting` + write transaction: re-read sale/movements/payment allocations/journal/prior return lines/reversals/channel custody/bank/session/stock/policy; recompute remaining qty and exact amounts; reject drift.
5. Consume approval once in the same transaction after exact canonical payload hash recomputation.
6. Generate deterministic ids/ref: `RJ` ref; child keys `<returnKey>:line:<n>:inventory`, `<returnKey>:allocation`, `<returnKey>:claim`, `<returnKey>:journal`.
7. Insert sellable restock positive `adjust` movement(s) directly through narrow internal writer; damaged lines no movement. Do not call public `postAdjust`/`postReversal` because those have independent posting/idempotency/permission semantics.
8. Call `postBusinessDocument` source type `sales_return`, `sourceId = sales_return:<refId>`, `sourceEventVersion=1`; its `businessWrite(journalId)` inserts return document/lines/allocation/claim/audit. Any failure rolls back journal and all business rows together.

### 6.2 Reverse return transaction order

1. Whole-document only; target must be posted and not already reversed.
2. Re-read claim/allocation/session/stock inside transaction. Verified claim blocks; cash reversal uses only original allocation session and blocks if closed; unverified claim becomes `cancelled` atomically.
3. Consume reversal approval once in transaction after recomputed payload.
4. Generate `RV` ref; insert inverse movement type `reversal` for every restock movement with negative qty, `from_loc` equal to the return location, and `reversal_of` pointing to the restock movement. Negative stock uses existing inventory policy and `inventory.negative_stock.override`; no approval for return reversal automatically grants negative-stock override.
5. Post full inverse journal with `reversal_of` return journal. Do not post a separate inventory reversal journal that double-counts.
6. `businessWrite` inserts `sales_return_reversals`, cancels unverified claim if present, and writes audit. Unique reversal constraint is once-only defense; CAS/unique failure rolls back all.

### 6.3 Claim verification atomicity

Verification is manual attestation/reference, never automatic reconciliation. In one transaction: re-read allocation/claim/channel custody snapshot, post journal source type `sales_return_refund_clearing` with `sourceId = sales_return_refund_clearing:<claimId>` and `sourceEventVersion=1`, then `businessWrite` performs exactly one CAS update `unverified→verified` containing method/reference/reason/actor/time/journal id. If `changes != 1`, throw `claim_not_unverified` so journal rolls back. Pass `<verifyKey>:journal` as the `postBusinessDocument` input idempotency key; the stored journal key is derived by the existing journal-service document-key algorithm. Same key exact replay returns original, different payload conflicts.

### 6.4 Drawer expected cash exactness

Create helper `computeDrawerExpectedCashMinor(db, sessionId)` used by both refund validation and `closeDrawerSession`. Legacy sale/payment/opening-float REAL values are converted only through explicit `parseExactDecimal` legacy-boundary conversion and round-trip validation; receivables/refund rows already stored as integer minor are read bigint-safe. It must sum exact minor units:

```text
openingFloatMinor (explicit legacy conversion, validated)
+ sale cash tender minor on session
- sale change minor on session
+ receivable counter cash effects minor on session
- posted cash refund allocation minor on session
+ return reversal cash-in effects attributed to original session
= expectedCashMinor
```

Logical refund/reversal terms are exact integer minor:

```text
refundOut(session)  = Σ refund_allocations.amount_minor
                      WHERE settlement_kind='drawer_cash_out'
                      AND refund_allocations.cash_session_id=session
reversalIn(session) = Σ refund_allocations.amount_minor
                      JOIN sales_return_reversals sr ON sr.return_id=refund_allocations.return_id
                      WHERE settlement_kind='drawer_cash_out'
                      AND sr.cash_session_id=session
```

Because V1 has exactly one allocation per return and reversal is whole-document/once-only, no proportional allocation or partial cash attribution is needed. `sr.cash_session_id` is a server-derived snapshot copied from the original cash allocation; client reversal input never supplies it.

Close persistence remains legacy compatibility fields until exact-money migration, but conversion/projection must be explicit and round-trip validated. No `/100` float arithmetic as authority. `insufficient_drawer_cash` is a physical ledger conflict and cannot be approval-overridden. Shared drawer remains blocked pending RR-G15/XG-5; conservative V1 requires `cash_sessions.cashier_id = actor_user_id`.

### 6.5 Generic reversal guard

`postReversal` must fail closed when `refId` belongs to `sales_return_documents` or `sales_return_reversals`, with actionable error directing caller to domain return reversal. Do not silently change semantics of legacy sale reversal; the broader sale cancellation/correction tension remains owner/accounting scope (RR-G10).

## 7. Permission dan approval matrix

### 7.1 Permission matrix

| Key | Status V1 | remoteRestricted | Location required | Default cashier seed | Responsibility |
|---|---|---:|---:|---:|---|
| `sales_return.read` | active | false | yes | yes, subject to RR-G4 exact grant | read returnable sale, return list/detail, claim queue in scope |
| `sales_return.create` | active | false | yes | yes, subject to RR-G4 exact grant | create anchored return base capability |
| `sales_return.refund.cash` | active | false | yes | no | create cash allocation or approval-backed exception |
| `sales_return.refund.external` | active | false | yes | no | create non-cash claim allocation or approval-backed exception |
| `sales_return.reverse` | active | true | yes | no | reverse whole return or approval-backed exception |
| `sales_return.claim.verify` | active | true | yes | no | verify external repayment claim or approval-backed exception |
| `sales_return.unanchored.create` | reserved-future | true | yes | no | future no-receipt return only; no route active V1 |
| `approval.decide.sales_return.create` | active | true | yes | no | decide return creation approvals |
| `approval.decide.sales_return.reverse` | active | true | yes | no | decide return reversal approvals |
| `approval.decide.sales_return.claim.verify` | active | true | yes | no | decide claim verification approvals |

Registry requirements:

- every key goes into `PERMISSION_DEFINITIONS`, route coverage or internal surface coverage, owner role automatic coverage, and validation tests;
- cashier seed only includes exact owner-approved subset. ADR floor says create/read cashier default, but RR-G4 still owns exact production assignment/PIN matrix; do not infer extra cash/external/reverse/verify keys;
- do not add any refund key to PIN allowlist until RR-G4 explicitly says which keys are PIN-safe;
- route permission remains only a gate. Service layer revalidates exact capability, location scope, actor session/device state, remote restriction, policy, approval payload, and state.

### 7.2 Approval action matrix

| Action type | Canonical amount metric | Universal pilot approval floor | Notes |
|---|---|---|---|
| `sales_return.create` | computed refund total minor | all cash refunds yes; external create open RR-G5 | approval can substitute missing settlement permission only when exact payload valid; hard deny cannot be approved |
| `sales_return.reverse` | original refund total minor | yes | whole-document only |
| `sales_return.claim.verify` | claim amount minor | yes | verification remains manual evidence, not bank truth automation |

Current `evaluateActionPolicy` supports only `amount_minor` with operator `gt`. Therefore V1 implementation must remain amount-only unless XG-2 approves a separate canonical engine extension. Do not invent `quantity_scaled` or `line_count` enforcement by writing raw rules the engine cannot evaluate.

Approval-backed exception semantics (the implementation reading of ADR “atau approval-backed”, not a loosening):

1. `sales_return.create` is always required for create. Cash settlement additionally requires `sales_return.refund.cash` or an exact valid approval payload; external settlement additionally requires `sales_return.refund.external` or an exact valid approval payload.
2. Reversal/claim verification require the sensitive permission or an exact valid approval payload. During pilot the universal approval floor still applies even to a directly permissioned owner/admin, so approval never bypasses four-eyes.
3. Approval never substitutes for base location scope, active actor/session, remote restriction, non-enumerating authorization, exact state, stock/cash physical availability, or hard-denied policy. Payload drift, expiry, self-decision, wrong code, or consume failure hard-fails the write.
4. Routes may use a broad alternative gate only to let such an approval-backed actor reach the service; route admission is never settlement authority.

Canonical approval payload requirements:

- `sales_return.create`: action type, receiptMode, referenceSaleRef, locationId, cashSessionId when present, reason category/note, exact lines (`originalMovementId`, `itemId`, fixed qty string, condition, server-computed gross/discount/refund minor strings), refund channel/bank/amount/custody;
- `sales_return.reverse`: action type, return id/ref, reason, server-computed refund total, allocation/cash-session identity needed to bind state;
- `sales_return.claim.verify`: action type, claim/allocation id, amount, method, canonical bounded `verificationReference` string, reason, target custody dimensions;
- cost/HPP is never in approval payload because approver queue may lack `inventory.cost.read`; cost remains deterministic from immutable movement + qty and is recomputed server-side.

`CANONICAL_APPROVAL_PAYLOAD_VALIDATORS` must gain explicit validators for all three action types. Unsupported action types stay fail-closed. Do not loosen existing `sale.price_override` validator.

## 8. Owner gates — format decision package ADR 0014

Status meanings: **closed by ADR floor** = implement as written; **exact-open** = sequencing labels the exact decision open even where a partial ADR/spec floor exists, so activation remains blocked; **open** = no implementation activation for affected scope; **deferred** = out of V1.

| Gate | Status | Decision needed / implementation behavior until decision |
|---|---|---|
| RR-G1 scope and allocation shape | closed by ADR floor | Anchored-only, exactly one allocation, purchase/deposit/potong/write-off deferred. No owner input needed for V1 unless changing scope. |
| RR-G2 exact numeric semantics | closed by ADR floor | Money minor scale 2, quantity scale 6, percent scale 6; no implicit factor-100 conversion. |
| RR-G3 COA/posting mapping | closed by ADR floor | `2300 Utang Refund Pelanggan`, `sales_return`, and `sales_return_refund_clearing` may be additive. Collision/missing mapping fail closed. |
| RR-G4 user/role/PIN matrix | exact-open | ADR floor: cashier create/read default; cash/reversal/verification/high-risk owner/admin or approval-backed. Exact decision still needed: final grants per role/user/location/remote/PIN. Until written, do not expand cashier seeds or PIN allowlist. |
| RR-G5 threshold matrix | exact-open | Universal approval floor for cash refund/reversal/verification. Exact decision still needed: amount/scope policy for external non-cash creation. Until written, external creation activation is blocked or explicitly owner-approved temporary rule must be recorded; plan does not invent one. |
| RR-G6 unanchored/no-receipt return | closed for V1, future open | Disabled and `feature_disabled`; future activation requires cap/frequency/valuation/fraud/attachment decisions. |
| RR-G7 verification method/verifier | exact-open | Method enum is fixed by spec and attachment never auto-verifies, but exact pilot verifier/method standards per channel are open. Blocks claim verification activation. |
| RR-G8 damaged evidence | exact-open | Spec floor proposes damaged note-only/no-restock/no-COGS-reversal mechanics, but owner must confirm that financial policy plus exact note/photo threshold and backup-byte implication. Blocks posting of any damaged line until answered; photo-required behavior remains disabled regardless until decided. |
| RR-G9 cross-location | closed by ADR floor | Cross-location return forbidden V1. |
| RR-G10 historical correction path | open | Sales already inventory-reversed legacy are ineligible for automatic refund. Exact owner-approved accounting/manual refund correction spec needed for those cases. |
| RR-G11 reversal constraints | closed by ADR floor | Whole-document only; verified external claim blocks; cash reversal blocked after original session closed. |
| RR-G12 generic reversal guard | closed by ADR floor | Guard approved even though it changes failure behavior for return-owned refs. Implement fail-closed. |
| RR-G13 attachment object activation/backup | exact-open | Refund spec names future-reserved types, but current attachment registry does not activate them; upload/activation/retention/backup-byte decisions remain open. Attachment activation is separate lane and non-goal here. |
| RR-G14 purchase return start | deferred | Only after supplier/payable/procurement prerequisites; not V1. |
| RR-G16 credit-financed sale refund eligibility | exact-open, newly surfaced by baseline v15 | Decide whether financed sales are always ineligible, eligible only when linked invoice outstanding is zero, or need a separate receivable-offset/potong-piutang lane. Until written, every sale with `total_financed_minor > 0`, a `customer_credit` payment allocation, or a linked sale receivable document is ineligible `unsupported_financed_sale`. |
| RR-G15 shared drawer accountability | exact-open | Until exact decision, cashier-owned-only remains the conservative implementation constraint and is not owner approval for shared drawer. Exact shared drawer model required before relaxing it. |

### 8.1 Key exact-open decision records — RR-G7/RR-G8/RR-G13/RR-G16

#### RR-G7 — verification method/verifier

Status: **exact-open dengan ADR floor; belum ada owner decision baru**.

Accepted control floor: verification is manual, permission-gated, audit-first, approval-backed during pilot, and attachment/photo bytes never auto-verify a claim. Method enum candidates are exactly `owner_attestation`, `bank_mutation_reference`, `provider_export_reference`.

Decision still needed: which methods are allowed per channel during pilot, who may verify per location/remote scope, whether direct permission plus approval or approval-backed exception is required, and what reference-quality standard is acceptable.

Implementation default before decision: claim creation mechanics may be built behind activation control, but verification endpoint/service activation remains disabled. Do not infer verifier authority from owner role membership.

#### RR-G8 — damaged evidence

Status: **exact-open; belum ada owner decision baru**.

Spec-proposed mechanics only: damaged lines do not restock and do not reverse inventory/COGS, with an inspection note required V1. Those mechanics are not an owner activation answer by themselves.

Decision still needed: owner confirmation that no inventory/COGS reversal for damaged lines is the intended financial policy, exact note minimum quality, whether/when photo evidence is mandatory, value/quantity threshold, actor/location scope, and whether missing external-byte backup continuity blocks photo-dependent pilot operation.

Implementation default before decision: do not activate production damaged-return posting. If owner approves the core financial policy but leaves photo timing open, implement note-only damaged evidence; do not create a fake upload field, do not require photos, and do not treat attachments as proof.

#### RR-G13 — attachment object activation and backup bytes

Status: **exact-open dengan ADR floor; aktivasi attachment terpisah**.

Accepted control floor: refund spec names future-reserved object types conceptually (`sales_return_document`, `refund_allocation`, `refund_repayment_claim`), but the current attachment registry V1 does not even activate those names; this is the documented registry conflict, not permission to upload.

Decision still needed: activation timing, retention, object-specific purposes, backup/restore treatment for external bytes, and whether external-byte continuity is a pilot blocker.

Implementation default before decision: non-null attachment ids are validation errors in refund verification; verification authority remains actor + method + reference + reason + approval/audit. This lane must not modify `src/attachments/object-registry.ts`.

#### RR-G16 — credit-financed sale refund eligibility

Status: **exact-open; newly surfaced by current v15 baseline**.

Facts: v14 receivables allow a sale to include `customer_credit` financing, a linked receivable invoice, exact `total_financed_minor`, and later receivable payments. Refund spec predates that baseline. Its sale invariant language (`sum allocation = total_paid`) does not directly describe financing allocations, and its full-line server-computed refund can otherwise refund value the customer has not yet paid while leaving the invoice outstanding. Potong/write-off piutang is explicitly deferred.

Decision still needed: whether such sales are always ineligible in V1, whether fully paid invoices may become eligible and what exact proof/outstanding query is authoritative, or whether refund-on-credit requires a separate owner-approved receivable-offset lane. The answer must also define behavior for partial payment, invoice reversal/cancellation, and mixed cash+credit tenders.

Implementation default before decision: fail closed with machine reason `unsupported_financed_sale` whenever `total_financed_minor > 0`, any original payment allocation uses a `creates_receivable` channel, or a sale-linked receivable document exists. Do not refund partially paid credit sales, do not mutate invoice/outstanding facts, and do not fabricate potong piutang.

### 8.2 Required owner-answer record format

Setiap jawaban atas gate **exact-open/open** harus ditulis sebagai decision record kecil gaya ADR 0014 sebelum activation, bukan hanya chat approval. Format minimum per gate:

```text
Status: accepted / rejected / deferred untuk scope exact
Context: dokumen otoritas dan baseline migration yang dipakai
Decision: actor/role/user/location/remote/PIN, method/threshold/timing, atau constraint exact
Consequences: scope yang aktif, scope yang tetap disabled, residual risk, migration/test evidence wajib
```

RR-G4/RR-G5 wajib menyebut actor/role/user/location/remote/PIN dan angka/scope threshold exact bila ada. RR-G7 wajib menyebut verifier dan method per channel. RR-G8 wajib menyebut financial policy damaged, note minimum, dan photo threshold/backup posture. RR-G13 wajib menyebut object types, retention, activation timing, dan backup-byte posture. RR-G15/XG-5 wajib menyebut cashier-owned versus shared-drawer accountability exact. RR-G16 wajib menyebut eligibility credit-financed sale dan bukti outstanding exact. Tidak ada “approve saja” yang memenuhi gate.

Cross-module gates that also bind this lane:

| Gate | Status | Implementation effect |
|---|---|---|
| XG-1 active opname conflict | open | Until exact decision, refund restock/reversal touching active opname item+location must fail closed or the entire posting slice stays disabled. |
| XG-2 policy metrics | exact-open | V1 uses amount-only because current engine supports only `amount_minor`; quantity/line metrics require owner-approved engine extension first. |
| XG-3 role matrix | open | Same production grant blocker as RR-G4. |
| XG-4 migration order | open until integration | v16 provisional only. |
| XG-5 drawer accountability | open | Same blocker as RR-G15. |
| XG-6 exact storage reconciliation | open | Must be resolved in exact-money/receivables handoff before activation. |

No gate answer may be invented by implementation. If an answer is required, stop and escalate rather than choosing “reasonable” defaults.

## 9. Explicit non-goals V1

- attachment upload/activation for `sales_return_document`, `refund_allocation`, `refund_repayment_claim`, or supplier returns;
- automatic bank/provider reconciliation or evidence bytes as verification authority;
- unanchored/no-receipt returns;
- cross-location returns;
- purchase return/supplier payable/RTV;
- customer deposit/store credit;
- potong piutang, write-off piutang, receivable cancellation, or changes to original invoice outstanding facts;
- multi-tender refund or proportional reversal of original payment allocations;
- partial line reversal or correction-style free journal;
- sale cancellation semantics beyond narrow return reversal;
- customer serial-returner fraud alerts fabricated without customer/history foundation;
- import/migration UI, batch/expiry, composite/bundle return semantics, tax reversal.

Attachment note: payment-attachment plan already states attachments never auto-verify refund claims. This lane only reserves future object semantics in docs/schema comments. Any upload activation requires owner-approved attachment spec delta and is explicitly out of scope.

## 10. Serial task breakdown

Numbering below is an implementation decomposition, not a new sequencing decision. Traceability to sequencing slices: RR-1/RR-2 map to refund slices RR-1/RR-2; RR-3 is the shared permission/approval prerequisite inside RR-1→RR-3; RR-4/RR-5/RR-6 map to refund slices RR-3/RR-4/RR-5; RR-7 is the thin HTTP boundary required before UI; RR-8 covers sequencing slices RR-6 and RR-7.

### Task SH-0 — Execution authorization freeze and integration contract

**Files:**

- No runtime files. Owner decision record/ADR update only if owner chooses to answer gates before implementation.
- Orchestrator integration note outside this lane; this lane does not create it.

**Dependencies:**

- This plan and all source docs read.
- Owner explicitly authorizes implementation lane.

**Interfaces consumed:**

- Source specs/ADRs and current orchestrator migration ordering; no code interface is consumed.

**Interfaces produced:**

- Exact list of gates answered for first slice, final migration lock target, and confirmation whether opname-first or owner-approved refund-first path is used.

**Acceptance criteria:**

- [ ] Owner states in writing which RR/XG gates are answered for the slice being started.
- [ ] Orchestrator confirms current `main` schema version and migration lock.
- [ ] Scope freeze confirms no attachment activation, unanchored, purchase return, deposit, write-off, or multi-tender.
- [ ] If refund-first is chosen, all six sequencing-plan hard blockers are explicitly accepted/satisfied: exact movement migration/cutover sufficient for exact restock/reversal, guarded generic reversal for return refs, exact drawer expected-cash formula reconciled to cash journal, universal approval for all pilot cash refunds/reversals/verifications, explicit XG-1 active-opname behavior, and strict serial migration ordering with no parallel financial-write migration lane.

**Verification:**

```bash
git diff --check
```

Structural review only for this governance task. Future runtime tasks use focused tests plus `npm run verify`.

**Steps (TDD):**
- [ ] Freeze scope and write down unanswered gates before any runtime/schema change.
- [ ] Treat missing/ambiguous owner answers as failing implementation preconditions; only owner-written answers turn them green.
- [ ] Record orchestrator migration lock and refund-first/opname-first choice before allowing RR-1 to start.

**Negative tests:**

- Not applicable to runtime, but integration checklist must treat missing/ambiguous owner answer as fail-closed, not as approval.

---

### Task RR-1 — Schema foundation v16 lane-local + COA/posting registration, posting disabled

**Files:**

- Create `src/db/refund-return-migration.ts`
- Modify `src/db/schema.ts`
- Create `tests/refund-return-schema.test.ts`
- Extend migration/schema rehearsal coverage inside `tests/refund-return-schema.test.ts`, following the atomic migration style already proven by `tests/receivables-schema.test.ts` and `tests/attachment-schema.test.ts`

**Dependencies:**

- SH-0 approval to start schema work.
- Current v15 schema inspected; no runtime return endpoint active.

**Interfaces consumed:**

- `applyMigrations(db, targetVersion)` migration orchestration and existing v1-v15 migration modules.
- Existing accounting COA/posting-rule table shapes and trigger conventions.

**Interfaces produced:**

```ts
export const MIGRATION_0016: string;
export function applyRefundReturnMigration(db: DatabaseSync): void;
```

Migration tables/procedures:

- `sales_return_documents`
- `sales_return_lines` plus `sales_return_lines_anchor_validate`
- `refund_allocations`
- `refund_repayment_claims` with limited state-transition trigger
- `sales_return_reversals`
- explicit sequence table `document_ref_sequences` for `RJ`/`RV` only
- indexes exactly needed for sale lookup, original movement lookup, allocation linkage, claim status/aging, reversal uniqueness
- immutable no-update/no-delete triggers for document/line/allocation/reversal tables
- opaque URL-safe id prefixes: `srt_<uuid>` return document, `srl_<uuid>` line, `rfa_<uuid>` allocation, `rfc_<uuid>` claim, `srr_<uuid>` reversal; refs (`RJ/RV`) remain display/operational identifiers, never path ids
- COA account `2300` additive only when absent; exact collision fails migration
- posting rule sets `rules-sales-return-v1` and `rules-sales-return-clearing-v1` with all slot mappings required by spec
- exact sequence table shape:

```sql
CREATE TABLE document_ref_sequences (
  document_type TEXT NOT NULL CHECK (document_type IN ('RJ','RV')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  period TEXT NOT NULL CHECK (length(period) = 4 AND period GLOB '[0-9][0-9][0-9][0-9]'),
  next_seq INTEGER NOT NULL CHECK (next_seq > 0),
  PRIMARY KEY (document_type, location_id, period)
);
```

`nextSalesReturnDocumentRef` must use the same location-code and current-period convention as existing refs, increment this table inside the write transaction, and return `<seq>/<type>/<location>/<period>`. The sequence row type must not be widened for `JL/BL/TR` in this lane.

Posting remains disabled because no service/route is registered in this task.

**Acceptance criteria:**

- [ ] Migration is additive, transactional, and rehearsed fresh v0→lane v16 and v15→lane v16.
- [ ] No new `REAL` column for money/quantity/percent/cost.
- [ ] `qty_scaled`, refund/cost/gross/discount minor fields are integer columns with correct CHECK constraints.
- [ ] `sales_return_lines` enforces exactly one anchor per return, refund equality, positive qty, sellable/movement linkage shape, and FK to sale movement.
- [ ] `refund_allocations` has `UNIQUE(return_id)` enforcing exactly one allocation V1.
- [ ] Claims cannot transition directly between invalid states; immutable identity fields cannot update.
- [ ] Immutable triggers fire for return documents/lines/allocations/reversals.
- [ ] Account `2300` collision with different name/type/normal balance fails closed.
- [ ] Rule lines require dimensions listed in spec: inventory/COGS item+location+source line, cash location+session, payable location+channel, revenue/discount location. Because posting-rule `required_dimensions_json` cannot express conditional presence, service builders must additionally include `bankId` whenever the channel/bank evidence has one; bank-required custody mappings fail closed when it is absent.
- [ ] `document_ref_sequences` proves damaged-only returns can still allocate monotonic `RJ/RV` refs without counting movements; duplicate final refs remain impossible through unique constraints.
- [ ] Existing account/rule-set id collision with different semantics fails closed rather than reuse.

**Verification:**

```bash
node --test tests/refund-return-schema.test.ts
npm run verify
```

**Steps (TDD):**

1. Write failing schema/static tests for table/column types, CHECK/FK/trigger behavior, `2300` collision, no-new-REAL, and sequence behavior.
2. Implement migration and schema wiring until focused tests pass.
3. Rehearse fresh and upgrade migrations; inspect rollback leaves no partial rows.

**Negative tests:**

- [ ] Insert line anchored to movement from another sale/item fails.
- [ ] Damaged line with movement id and sellable line without movement id fail.
- [ ] Insert/update/delete immutable rows fail.
- [ ] Claim direct `verified` insert missing method/reference/reason/journal fails; invalid status transition fails.
- [ ] Existing unrelated `2300` account causes migration failure rather than reuse.
- [ ] Static scan proves no `REAL` in the new migration.

---

### Task RR-2 — Exact return math, legacy conversion, and returnable read model

**Files:**

- Create `src/sales-returns/types.ts`
- Create `src/sales-returns/exact-math.ts`
- Create `src/sales-returns/returnable.ts`
- Create `tests/sales-return-exact-math.test.ts`
- Create `tests/sales-return-returnable.test.ts`

**Dependencies:**

- RR-1 schema foundation.
- Exact utilities current-main.
- Existing sale/movement/payment allocation schema.

**Interfaces consumed:**

- `parseExactDecimal`, `exactDecimalToString`, `multiplyExactDecimal`, `divideExactDecimal`, `roundHalfUpToMinorUnits` from `src/lib/exact-number.ts`.
- `parseQuantityString`, `formatQuantityString`, quantity/money/percent branded types from `src/lib/exact-values.ts`.
- `canAccessLocation`/`requireCapability` and `ActorContext` authorization types.

**Interfaces produced:**

```ts
export type ReturnCondition = 'sellable' | 'damaged';

export interface ReturnLineInput {
  originalMovementId: number;
  qty: string;
  condition: ReturnCondition;
  inspectionNote?: string;
}

export interface OriginalSaleLineEvidence {
  originalMovementId: number;
  itemId: number;
  originalQtyScaled: bigint;
  originalQtyText: string;
  unitPriceText: string;
  discountPercentText: string;
  unitCostText: string | null;
  legacyRejectionReasons: string[];
}

export interface ReturnLineComputation {
  qtyScaled: bigint;
  qtyText: string;
  grossReversalMinor: bigint;
  discountReversalMinor: bigint;
  refundMinor: bigint;
  costReversalMinor: bigint;
}

export function computeReturnLineComputation(args: {
  evidence: OriginalSaleLineEvidence;
  qtyBeforeScaled: bigint;
  qtyAfterScaled: bigint;
  condition: ReturnCondition;
}): ReturnLineComputation;

export interface ReturnableSaleLine extends OriginalSaleLineEvidence {
  returnedQtyScaled: bigint;
  returnedQty: string;
  remainingQtyScaled: bigint;
  remainingQty: string;
  eligibility: { status: 'eligible' | 'ineligible'; reasons: string[] };
}

export interface ReturnableSaleReadModel {
  sale: {
    refId: string;
    locationId: number;
    createdAt: string;
    totalMinor: string;
    totalPaidMinor: string;
    totalFinancedMinor: string;
    changeMinor: string;
    payments: Array<{ allocationId: number; channelCode: string; bankId: number | null; amountMinor: string; createsReceivable: boolean }>;
    eligibility: { status: 'eligible' | 'ineligible'; reasons: string[] };
  };
  lines: ReturnableSaleLine[];
}

export function getReturnableSale(db: DatabaseSync, actor: ActorContext, refId: string): ReturnableSaleReadModel;
```

**Acceptance criteria:**

- [ ] Input qty strings parse through exact quantity scale 6; over-precision rejected rather than rounded. Stored/API `qty_text` and `discount_percent_text` are fixed scale-6 strings, `unit_price_text` is fixed scale-2 major-unit decimal, and `unit_cost_text` is canonical exact decimal evidence without rounding or silent precision loss.
- [ ] Cumulative target math is pure integer/exact decimal arithmetic; no epsilon.
- [ ] Golden cases cover fractional qty, repeated partial returns, repeating discount, zero discount, long moving-average cost, full return exact equality, and round-to-zero rejection.
- [ ] Remaining qty derives only from original movement + immutable return lines minus whole-document reversed returns, never current stock balance.
- [ ] Duplicate original movement lines rejected.
- [ ] Legacy sale already inventory-reversed is ineligible with machine reason.
- [ ] Missing cost evidence for sellable, taxed sale, credit-financed sale (`unsupported_financed_sale` until RR-G16), mismatched monetary/financing payment allocation sums, change invariant mismatch (`change_amount != total_paid - total` after explicit exact conversion, or exact `change_minor` inconsistency when v14 exact columns exist), missing sale journal, unsupported composite/bundle shape, and precision-unsupported evidence are fail-closed reasons.
- [ ] Cost/HPP is absent unless actor has `inventory.cost.read`.
- [ ] Pre-v14 sales with null exact financing columns project `totalFinancedMinor` as `"0"` only after proving no financing allocation/linked receivable exists.
- [ ] 404/non-enumerating behavior does not leak sale existence across location/permission boundary.

**Verification:**

```bash
node --test tests/sales-return-exact-math.test.ts tests/sales-return-returnable.test.ts
npm run verify
```

**Steps (TDD):**

1. Write golden exact-math tests first, including cumulative before/after cases and full-return equality.
2. Write failing read-model fixtures for eligibility, remaining qty, reversed returns, and redaction.
3. Implement pure math then read model; refactor only after all focused tests pass.

**Negative tests:**

- [ ] Raw JSON number/decimal over 6 fractional qty rejected.
- [ ] Float-noise legacy qty/percent that is not representable produces `legacy_precision_unsupported`, never silent rounding.
- [ ] Reversed return restores remaining qty exactly once.
- [ ] Concurrent fixture math cannot over-return because transaction-time recompute is required (unit seam test here; race test in RR-3).
- [ ] Cost fields are redacted without `inventory.cost.read`.

---

### Task RR-3 — Approval validators, permission registry, policy integration seams

**Files:**

- Modify `src/identity/permission-registry.ts`
- Modify `src/identity/approvals.ts`
- Create `src/sales-returns/approval-payloads.ts`
- Create `tests/sales-return-approval-payloads.test.ts`
- Modify `tests/identity-permissions.test.ts` and `tests/permission-coverage.test.ts`

**Dependencies:**

- RR-2 canonical input/computation types.
- Owner gates RR-G4/RR-G5/XG-2/XG-3 either answered or scope explicitly blocked.

**Interfaces consumed:**

- `CreateSalesReturnInput`, `ReturnLineComputation`, and exact decimal string contracts from RR-2.
- Existing `CANONICAL_APPROVAL_PAYLOAD_VALIDATORS`, approval action/decision service, permission registry validation, and `evaluateActionPolicy` contracts.

**Interfaces produced:**

```ts
export function canonicalSalesReturnCreateApprovalPayload(args: {
  input: CreateSalesReturnInput;
  lines: ReturnLineComputation[];
  refundTotalMinor: bigint;
  custody: ChannelCustody;
}): Record<string, unknown>;

export function canonicalSalesReturnReverseApprovalPayload(args: {
  returnId: string;
  refId: string;
  reason: string;
  refundTotalMinor: bigint;
  allocationId: string;
  cashSessionId: number | null;
}): Record<string, unknown>;

export function canonicalRefundClaimVerifyApprovalPayload(args: {
  claimId: string;
  refundAllocationId: string;
  amountMinor: bigint;
  verificationMethod: RefundVerificationMethod;
  verificationReference: string;
  reason: string;
  attachmentId: string | null;
}): Record<string, unknown>;
```

`CANONICAL_APPROVAL_PAYLOAD_VALIDATORS` gains exact validators for `sales_return.create`, `sales_return.reverse`, `sales_return.claim.verify`.

**Acceptance criteria:**

- [ ] All permission keys in section 7.1 registered with correct remote/location metadata and route/internal coverage.
- [ ] Owner role top-up covers new keys; cashier/admin seeds only change to exact owner-approved floor, never implicit broad grants.
- [ ] Approval payload includes server-computed qty/refund/channel/custody facts and excludes plaintext approval code/cost/HPP.
- [ ] Payload hash changes on qty, condition, channel, bank, session, computed amount, reason, or source sale drift.
- [ ] Unsupported/malformed approval action/payload fails closed.
- [ ] Decision permission keys work through canonical dynamic approval decision route coverage.
- [ ] Policy integration uses only supported `amount_minor` unless XG-2 approved engine extension exists; malformed unsupported metrics fail closed.

**Verification:**

```bash
node --test tests/sales-return-approval-payloads.test.ts tests/identity-permissions.test.ts tests/permission-coverage.test.ts
npm run verify
```

**Steps (TDD):**

1. Add registry coverage failures for every new key and canonical validator absence.
2. Add payload golden/hash-drift/secret-exclusion tests.
3. Implement registry/validators/helpers; re-run full identity tests.

**Negative tests:**

- [ ] Validator rejects raw numbers, missing line anchor, bad qty scale, unknown condition, client-supplied amount shape, and unknown keys.
- [ ] Self-decision remains forbidden by existing approval service.
- [ ] Wrong/expired approvals and payload mismatch are not consumed.
- [ ] Reserved `sales_return.unanchored.create` has no active route/service path.
- [ ] Remote actor without `remote.admin` cannot use reverse/verify/decide keys.

---

### Task RR-4 — Anchored return creation end-to-end, cash settlement first

**Files:**

- Create `src/sales-returns/refs.ts`
- Create `src/sales-returns/inventory.ts`
- Create `src/sales-returns/journal.ts`
- Create `src/sales-returns/service.ts`
- Create `tests/sales-return-create.test.ts`
- Create `tests/sales-return-create-race.test.ts`
- Modify `src/payments.ts` so refund validation and `closeDrawerSession` share the exact expected-cash helper before cash refund activation

**Dependencies:**

- RR-1/RR-2/RR-3 complete.
- External sequencing-plan SH-1 activation prerequisites satisfied.
- RR-G4/RR-G5 either provide the written exact role/user/location activation answer for the cash pilot or the task stops before production/route activation; universal cash approval mechanics are implemented regardless.

**Interfaces consumed:**

- `getReturnableSale`/`computeReturnLineComputation` from RR-2 and canonical approval payload builders from RR-3.
- `executePosting`, `classifyPostingRequest`, `transacted`, inventory stock-policy helpers, `consumeApproval`/`validateApprovalForConsumption`, and `postBusinessDocument` existing seams.
- Active channel custody/accounting posting-rule mappings and open cash-session facts.

**Interfaces produced:**

```ts
export interface CreateSalesReturnInput {
  idempotencyKey: string;
  receiptMode: 'anchored';
  referenceSaleRef: string;
  locationId: number;
  cashSessionId?: number;
  reasonCategory: 'customer_changed_mind' | 'defective' | 'wrong_item' | 'pricing_error' | 'expired' | 'other';
  reasonNote: string;
  lines: ReturnLineInput[];
  refund: {
    channelCode: string;
    bankId?: number | null;
    originalPaymentAllocationId?: number;
  };
  approval?: { approvalId: string; code: string };
}

export interface CreateSalesReturnResult {
  returnId: string;
  refId: string;
  status: 'posted';
  refundTotalMinor: string;
  journalId: string;
  lines: Array<{ lineId: string; remainingQtyAfter: string }>;
  refundAllocation: { id: string; settlementKind: 'drawer_cash_out' | 'external_repayment_claim'; amountMinor: string };
  claim: null | { id: string; status: 'unverified' };
  idempotentReplay: boolean;
}

export function nextSalesReturnDocumentRef(db: DatabaseSync, typeCode: 'RJ' | 'RV', locationId: number): string;
export function computeDrawerExpectedCashMinor(db: DatabaseSync, cashSessionId: number): bigint;
export function createSalesReturn(db: DatabaseSync, input: CreateSalesReturnInput, policy: PostingPolicy, auditContext?: PostingAuditContext): CreateSalesReturnResult;
```

**Acceptance criteria:**

- [ ] Create is anchored-only and cross-location forbidden.
- [ ] Server recomputes eligibility, remaining qty, amounts, channel custody, bank requirements, session/device/location, drawer availability, policy, and approval payload inside transaction.
- [ ] Exactly one refund allocation is written. Client amount input is rejected as malformed, never ignored or trusted.
- [ ] Cash refund requires active channel, custody `cash_drawer`, no bank id, open same-location/device session, conservative `cashier_id = actor_user_id`, and sufficient exact expected cash. Validation computes `expectedNowMinor - newRefundMinor >= 0` inside the same write transaction; stale preview never authorizes cash-out.
- [ ] `computeDrawerExpectedCashMinor` is introduced in this task and `closeDrawerSession` uses it before cash refund activation, including already-existing sale/receivable effects plus posted refund outflows.
- [ ] Sellable lines create positive `adjust` movement with `to_loc` equal to return location, exact cost snapshot compatibility projection, movement note exactly `sales_return:<reasonCategory>` with no free-form customer text, and authoritative `sales_return_lines.inventory_movement_id` link; damaged lines create no movement and no cost reversal.
- [ ] Journal is balanced exact and matches §10.1; source type/id/version exactly specified.
- [ ] `payment_allocations` original rows are untouched. `refund_allocations.original_payment_allocation_id` is either NULL or a validated allocation belonging to the same original sale; it is trace metadata only and never mutates, settles, or reverses the original allocation.
- [ ] Approval consume, docs/lines/movements/allocation/journal/audit commit or rollback together.
- [ ] Exact replay returns original with `idempotentReplay=true`; same key/different payload conflicts; restart-after-crash cannot duplicate rows.
- [ ] Ref sequence works for damaged-only return.

**Verification:**

```bash
node --test tests/sales-return-create.test.ts tests/sales-return-create-race.test.ts
npm run verify
```

**Steps (TDD):**

1. Write failing golden posting test for one cash return with sellable+damaged lines and expected journal/rows.
2. Write failing negative/idempotency/race tests before implementation.
3. Implement narrow internal inventory writer, ref sequencer, journal builder, and service orchestration; then wire exact drawer helper.

**Negative tests:**

- [ ] `return_qty_exceeded` on stale/concurrent remaining qty.
- [ ] `insufficient_drawer_cash`, `drawer_session_required`, session/device/location mismatch, shared-cashier session denied.
- [ ] Inactive channel, cash channel with bank id, mismatched original payment allocation, taxed sale, legacy unsupported evidence, credit-financed sale fail-closed before RR-G16.
- [ ] Approval expiry/wrong attempts/self-decision/payload drift/consume-once and rollback after business failure.
- [ ] Simulated failure after journal insert/before business write leaves no document/movement/allocation/audit side effects.

---

### Task RR-5 — Non-cash repayment claim creation and manual verification clearing

**Files:**

- Extend `src/sales-returns/service.ts`
- Create `src/sales-returns/claims.ts`
- Create `tests/sales-return-claims.test.ts`
- Create `tests/sales-return-claims-race.test.ts`

**Dependencies:**

- RR-4 create path.
- RR-G7 exact verifier/method pilot decision or verification activation remains disabled.
- RR-G13 understood: no attachment activation.

**Interfaces consumed:**

- `CreateSalesReturnResult` allocation/claim identity and journal slots from RR-4.
- `postBusinessDocument`, approval validators, permission enforcement, and exact minor bigint serialization helpers.

**Interfaces produced:**

```ts
export type RefundVerificationMethod = 'owner_attestation' | 'bank_mutation_reference' | 'provider_export_reference';

export interface VerifyRefundRepaymentClaimInput {
  idempotencyKey: string;
  verificationMethod: RefundVerificationMethod;
  verificationReference: string;
  reason: string;
  attachmentId?: string | null;
  approval?: { approvalId: string; code: string };
}

export interface VerifyRefundRepaymentClaimResult {
  claimId: string;
  refundAllocationId: string;
  status: 'verified';
  verificationJournalId: string;
  idempotentReplay: boolean;
}

export function verifyRefundRepaymentClaim(db: DatabaseSync, claimId: string, input: VerifyRefundRepaymentClaimInput, actorContext: ActorContext, auditContext?: PostingAuditContext): VerifyRefundRepaymentClaimResult;
```

**Acceptance criteria:**

- [ ] Non-cash creation posts liability to `refund.payable` and creates exactly one `unverified` claim atomically; drawer cash unaffected.
- [ ] Verification requires active permission/approval path, exact method enum, idempotency key, location/remote enforcement, and canonical non-empty `verificationReference`/`reason` each bounded to 500 characters using the existing text-validation convention.
- [ ] `attachmentId` non-null is validation error until attachment registry explicitly activates the object type in a separate lane.
- [ ] Journal exactly Dr `refund.payable` / Cr custody asset (`sale.asset.bank` or `sale.asset.clearing`) with required dimensions and bounded `transferReference`.
- [ ] CAS `unverified→verified` occurs in `businessWrite`; `changes != 1` throws `claim_not_unverified` and rolls back journal.
- [ ] Verification never mutates original sale payment allocation, never writes a payment allocation, and is labeled manual attestation/reference.
- [ ] Duplicate verification attempts and concurrent verifiers produce truthful replay/conflict, never double journal/state.

**Verification:**

```bash
node --test tests/sales-return-claims.test.ts tests/sales-return-claims-race.test.ts
npm run verify
```

**Steps (TDD):**

1. Write lifecycle/journal golden tests for bank-direct and provider-custody channels.
2. Write CAS/concurrency/idempotency failures first.
3. Implement claim service and rollback-safe journal linkage.

**Negative tests:**

- [ ] Empty method/reference/reason rejected.
- [ ] Verified/cancelled claim verify returns conflict and no journal.
- [ ] Claim/allocation/channel custody mismatch fails `claim_allocation_mismatch`.
- [ ] Attachment id before registry activation rejected.
- [ ] Same verify idempotency key/different payload conflicts; exact replay returns original.
- [ ] Audit contains bounded reference/hash and no secrets/attachment bytes.

---

### Task RR-6 — Whole-document reversal, generic reversal guard, drawer close exact integration

**Files:**

- Create `src/sales-returns/reversal.ts`
- Modify `src/posting.ts` for narrow return-owned ref guard in `postReversal`
- Modify `src/payments.ts` close drawer calculation to use exact shared helper
- Create `tests/sales-return-reversal.test.ts`
- Create `tests/sales-return-reversal-race.test.ts`
- Modify `tests/payments.test.ts` for drawer-close exact regression coverage

**Dependencies:**

- RR-4/RR-5 complete.
- XG-5/RR-G15 exact drawer decision or conservative cashier-owned-only confirmed.
- XG-1 active-opname behavior decided or affected reversal blocked.

**Interfaces consumed:**

- Return/allocation/claim immutable rows and `computeDrawerExpectedCashMinor` from RR-4/RR-5.
- Existing negative-stock policy evaluation/audit seam and `postReversal` implementation to guard without broad refactor.
- `postBusinessDocument` reversal-link support (`reversalOf`) and approval consume seam.

**Interfaces produced:**

```ts
export interface ReverseSalesReturnInput {
  idempotencyKey: string;
  reason: string;
  approval?: { approvalId: string; code: string };
}

export interface ReverseSalesReturnResult {
  reversalId: string;
  reversalRefId: string;
  returnId: string;
  returnRefId: string;
  journalId: string;
  inventoryReversalMovementIds: number[];
  claimStatus: 'cancelled' | null;
  idempotentReplay: boolean;
}

export function reverseSalesReturn(db: DatabaseSync, returnId: string, input: ReverseSalesReturnInput, policy: PostingPolicy, auditContext?: PostingAuditContext): ReverseSalesReturnResult;
```

**Acceptance criteria:**

- [ ] Reversal is whole-document, once-only, and inverse-exact for inventory/journal/money.
- [ ] Reversal client never chooses a cash session; server derives original allocation session and blocks after close with `return_reversal_session_closed`.
- [ ] Verified claim blocks reversal; unverified claim transitions to `cancelled` atomically.
- [ ] Negative stock behavior follows inventory policy and exact permission/audit; failure reverses everything, so stock and money never split.
- [ ] Generic `postReversal` rejects return-owned refs with actionable domain error while leaving unrelated legacy behavior unchanged.
- [ ] `closeDrawerSession` and refund validation call the same exact helper and include cash refund outflows plus reversal cash-in attribution.
- [ ] Journal inverse uses `reversal_of` original return journal and never double-posts separate inventory reversal journal. It follows the existing journal-reversal identity convention: same source type/source id as the original return journal, `sourceEventVersion` incremented, deterministic reverse-mode journal idempotency key, and once-only `reversal_of` conflict behavior.

**Verification:**

```bash
node --test tests/sales-return-reversal.test.ts tests/sales-return-reversal-race.test.ts
node --test tests/payments.test.ts
npm run verify
```

**Steps (TDD):**

1. Write failing once-only reversal state/journal/drawer fixtures.
2. Write failing generic guard regression tests.
3. Implement reversal service, exact drawer helper, close integration, and guard; run race/restart matrix.

**Negative tests:**

- [ ] Double reverse/concurrent reverse/verify-cancel race cannot produce duplicate reversal or mixed state.
- [ ] Cash reversal after original session close blocked without partial effects.
- [ ] Verified claim reversal blocked; cancelled/unverified claim accounting correct.
- [ ] Negative stock denied reversal leaves stock, journal, claim, and return all unchanged.
- [ ] Generic reversal of `RJ/RV` refs rejected; sale ref behavior not silently altered.
- [ ] Close drawer exact regression covers sale cash, change, receivable counter payment/reversal, refund outflow, and return-reversal inflow.

---

### Task RR-7 — HTTP API routes, error taxonomy, and read endpoints

**Files:**

- Create `src/server/sales-return-routes.ts`
- Modify `src/server/http.ts`
- Create `src/sales-returns/read-models.ts`
- Create `tests/sales-return-routes.test.ts`
- Modify `tests/permission-coverage.test.ts`

**Dependencies:**

- RR-4/RR-5/RR-6 domain services complete.
- RR-G4/RR-G5/RR-G7 activation decisions final enough for exposed mutations.

**Interfaces consumed:**

- Domain services `getReturnableSale`, `createSalesReturn`, `reverseSalesReturn`, `verifyRefundRepaymentClaim` and their exact result types.
- `RouteDefinition`, `ApiError`, route location selectors, CSRF/auth enforcement, and `requireCapability`/`canAccessLocation`.

**Interfaces produced:**

Routes exactly following spec. Primary route permissions are: `sales_return.read` for reads, `sales_return.create` for create, `sales_return.reverse` for reversal, and `sales_return.claim.verify` for verification. Reversal/verification routes may list `sales_return.read` as an alternative route gate solely so an approval-backed actor can reach the service; service remains authoritative and direct invocation without the sensitive permission or exact approval remains forbidden.


- `GET /api/sales/returnable?refId=<url-encoded>`
- `POST /api/sales-returns`
- `GET /api/sales-returns`
- `GET /api/sales-returns/:id`
- `POST /api/sales-returns/:id/reversal`
- `GET /api/refund-repayment-claims`
- `POST /api/refund-repayment-claims/:id/verify`

For all `:id` routes, `id` is the opaque internal id (`srt_...` or `rfc_...`), never the slash-containing operational ref. List/detail read-model interfaces include keyset pagination `(createdAt,id)` and filters `locationId`, `status`, `settlementKind`, `claimStatus`; amount/qty strings everywhere.

**Acceptance criteria:**

- [ ] Router entries use compile-time registered permissions, CSRF on mutations, auth required, and correct location selectors.
- [ ] Sale ref remains query parameter because operational refs contain slashes.
- [ ] Error taxonomy: 400 validation snake_case, 401 unauthenticated, 403 forbidden/policy_denied/APPROVAL_REQUIRED/feature_disabled, 404 non-enumerating not_found, 409 state/conflict errors.
- [ ] Domain errors map exactly to minimum spec codes without leaking SQLite internals or secret data.
- [ ] Cost/HPP omitted from list/detail/create response unless `inventory.cost.read`; cashier create response never includes cost.
- [ ] Unknown keys, oversized bodies, malformed path/query, duplicate query semantics, and cross-location access fail safely.
- [ ] Approval-required response carries normalized draft payload but no cost/HPP or approval secret.

**Verification:**

```bash
node --test tests/sales-return-routes.test.ts
npm run verify
```

**Steps (TDD):**

1. Write HTTP contract golden tests per route, including auth/CSRF/permission/location/remote matrix.
2. Write error taxonomy negative tests first.
3. Implement routes/read models/registration; run full server suite.

**Negative tests:**

- [ ] Unauthenticated/CSRF-missing mutation rejected.
- [ ] Wrong location gets 404 or bounded authorization failure without existence leak.
- [ ] `unanchored` create returns `feature_disabled` 403.
- [ ] claim verify remote actor without `remote.admin` rejected even if permission exists.
- [ ] `idempotentReplay` is true only on exact replay, not on different actor/key/payload shapes.

---

### Task RR-8 — Cashier/admin UI minimum, audit/fraud inputs, final hardening

**Files:**

- Create `src/client/sales-return-api.ts`
- Create `src/client/screens/SalesReturnScreen.tsx`
- Create `src/client/screens/sales-return-model.ts`
- Create `src/client/screens/admin/SalesReturnsScreen.tsx`
- Create `src/client/screens/admin/sales-return-admin-model.ts`
- Modify `src/client/App.tsx` and `src/client/auth.ts` for hash-route/module registration
- Create `tests/client-sales-return-model.test.ts` and `tests/client-sales-return-admin-model.test.ts`; extend the existing `tests/browser-qa/` harness only for critical-flow coverage
- Create `tests/sales-return-audit-fraud-inputs.test.ts`

**Dependencies:**

- RR-7 API stable.
- UI implementation must invoke required project UI skills in that future implementation lane and pass anti-slop review before merge.

**Interfaces consumed:**

- Stable HTTP contracts from RR-7, existing `apiGet`/mutation helpers, formatting utilities, module visibility/hash routing in `src/client/auth.ts` and `src/client/App.tsx`.
- Audit/read projections and existing admin/cashier state-model conventions.

**Interfaces produced:**

- typed client API wrappers returning decimal strings;
- cashier state machine: `idle | loadingSale | saleReady | posting | approvalRequired | success | error`;
- admin claim verification/reversal state machines;
- audit read projection shapes for fraud inputs.

**Acceptance criteria:**

- [ ] Cashier flow implements lookup, eligibility, lines, qty/condition/reason, settlement selector, server-derived estimate, cash session/cash availability reason, approval modal, immutable success receipt, and error/empty/loading states exactly in spec §16.
- [ ] Admin implements return list/detail chain, open claims queue, verification form, reversal control eligibility, remote/permission-shaped hiding/disabling.
- [ ] Exact strings are rendered from server strings/formatting helpers; UI never uses JS `Number` as authority.
- [ ] Cost/HPP absent without permission.
- [ ] Attachment reserved state is explained as unavailable/future; no fake upload requirement or fake photo proof.
- [ ] Audit events contain minimum safe facts and bounded strings; no approval code, credential, attachment bytes, or unauthorized cost.
- [ ] Fraud inputs available: frequency/value, cash ratio/close proximity, channel mismatch, post-discount return, approver pair, damaged ratio, claim aging/duplicate reference, reversal-after-restock sale, round/repeated small returns, probing attempts.
- [ ] No fabricated customer serial-returner alerts.
- [ ] Complete spec §18 matrix is mapped to tests; gaps are explicit blockers, not skipped silently.

**Verification:**

```bash
node --test tests/sales-return-audit-fraud-inputs.test.ts tests/client-sales-return-model.test.ts tests/client-sales-return-admin-model.test.ts
npm run verify
npm run test:browser
```

Browser command may be narrowed to the project’s focused browser QA target if one exists, but final lane verification must include full `npm run verify` and relevant browser evidence.

**Steps (TDD):**

1. Write state-model tests and audit projection fixture tests before UI wiring.
2. Implement API/state machine and screens incrementally.
3. Run browser QA critical paths, permission-shaped negative states, accessibility/anti-slop review, and final full verification.

**Negative tests:**

- [ ] Permissionless user sees exact empty state and cannot submit through crafted client state.
- [ ] Ineligible sale blocks input visibly; no silent disabled-only behavior.
- [ ] Stale server estimate mismatch forces refresh/error rather than posting client arithmetic.
- [ ] No open session/insufficient cash shows reason before submit.
- [ ] Admin verified claim reversal is visibly blocked and server still rejects forged request.
- [ ] Cost/HPP is absent in rendered HTML/API fixture for cashier.
- [ ] Audit/fraud fixtures contain no secrets or attachment bytes.

## 11. Required test-matrix traceability

Spec §18 categories must remain traceable to implementation evidence:

1. exact golden math — RR-2;
2. remaining qty/concurrency/reversal restore — RR-2/RR-4/RR-6;
3. legacy conversion rejection — RR-2/RR-4;
4. inventory guard/negative-stock override — RR-4/RR-6;
5. balanced journals/dimensions/reversal inverse — RR-4/RR-5/RR-6;
6. drawer expected cash and insufficient funds — RR-4/RR-6;
7. approval expiry/wrong attempts/self-decision/consume once/atomic rollback — RR-3/RR-4/RR-5/RR-6;
8. permission/remote/location coverage — RR-3/RR-7/RR-8;
9. idempotency replay/restart — every mutation task;
10. HTTP taxonomy — RR-7;
11. claim lifecycle — RR-5/RR-6;
12. UI states/no cost leak/exact strings — RR-8;
13. schema static no-new-REAL/immutable triggers/FK/migration rehearsal — RR-1;
14. fraud/audit inputs without secrets — RR-8.

A task is not complete if its negative tests are missing or replaced by happy-path-only coverage.

## 12. Documentation/implementation handoff

This planning lane is docs-only. Valid verification for this document itself is structural:

```bash
git diff --check
```

Plus self-review that only `docs/design/refund-return-implementation-plan.md` changed. This document does **not** claim runtime `npm run verify` was executed here. Future implementation tasks must run focused tests and full `npm run verify` as written above.
