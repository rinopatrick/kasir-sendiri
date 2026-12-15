# EM10 inventory path fix — 2026-12

## Scope

Lane `fix-em10-inventory-paths` fixes the latent EM10 retired-schema failures identified by `inventory-invariants-audit-2026-12.md` / IA-6, plus the directly blocking inventory/refund paths discovered while unblocking them:

1. stock-opname exact adjustment insertion into `movements`;
2. return/refund sale read model evaluation;
3. sellable-return restock and return-reversal inventory writes;
4. standalone inventory adjustment and inventory valuation readers/writers in the same movement seam;
5. exact drawer cash evaluation insofar as it blocks cash refund creation after retirement.

This lane does **not** attempt to make every unrelated EM9/EM10 surface complete; the remaining out-of-scope residual is listed explicitly below.

## Implementation changes

- `src/opname/stock.ts`: after EM10 retirement, `insertExactInventoryMovement` inserts only exact authority columns (`qty_scaled`, `unit_cost_minor`). Before retirement it continues writing legacy NOT NULL compatibility columns together with exact shadow columns because the pre-EM10 schema requires them.
- `src/sales-returns/returnable.ts`: added an EM10 exact read path. It reads `sale_documents.*_minor`, `payment_allocations.amount_minor`, and movement `qty_scaled` / `unit_cost_minor` / `unit_price_minor` / `discount_percent_scaled`; it no longer touches retired `pa.amount` or legacy movement columns in retired mode. The pre-EM10 legacy read path is unchanged.
- `src/sales-returns/service.ts` and `src/sales-returns/reversal.ts`: return restock and return-reversal movement writes now use exact-only movement columns after retirement; their stock/cost evidence reads use exact columns in retired mode.
- `src/payments.ts`: `expectedDrawerCashComponentsMinor` now uses authoritative `payment_allocations.amount_minor` whenever exact authority/retirement is active. Fraud payment evidence remains the custody-flag snapshot, but it is no longer incorrectly required as the amount source for migrated rows. This fixes the downstream cash-refund blocker `sale cash payment exact evidence unavailable` for sessions containing migrated pre-exact allocations.
- `src/posting.ts`: standalone adjustments now resolve the exact input seam (`exactInput.qty` / `exactInput.unitCostMinor`) instead of treating it as decorative. Exact/legacy conflicts fail closed; positive adjustments require exact cost in EM10; negative adjustments use exact quantity and exact moving-average cost.
- `src/transfers.ts`: transfer history derives its compatibility numeric quantity from exact scale-6 evidence after retirement instead of selecting retired `qty`.
- `src/accounting/read-models.ts`: inventory valuation reconciliation reads exact quantity/cost columns after retirement and computes valuation with integer scaled arithmetic.
- `src/fraud/scanner.ts`: movement-based adjustment valuation and reversal-inverse comparison prefer exact movement evidence when present. Unrepresentable legacy evidence remains fail-closed/unknown rather than crashing the scan or being misread through retired columns.

## Audit result for retired columns

A repository sweep was made for operational SQL references to legacy `qty`, `unit_cost`, and payment `amount` in inventory-movement writers/readers and the refund path. Remaining references fall into these intentional categories:

1. schema/migration machinery (`src/db/schema.ts`, EM6/EM7/EM10 migration code), which must know retired columns in order to convert, rebuild, or verify them;
2. explicitly guarded pre-EM10 compatibility branches selected through `isExactMoneyEm10RetirementComplete` / exact-authority mode checks;
3. legacy backup/restore machinery whose purpose is to read pre-migration backup files;
4. `stock_balance_projection.qty`, which still exists after EM10 as a derived compatibility projection rebuilt from exact `qty_scaled`; it is not one of the retired movement columns;
5. legacy-only average-cost helpers in `src/posting.ts`, retained for pre-EM10 mode. Their EM10 callers are explicitly gated to exact paths, so they are unreachable after retirement.

No unguarded operational inventory-movement write/read path found in this sweep still references retired `movements.qty`, `movements.unit_cost`, or `payment_allocations.amount` in EM10 mode.

## Owner/scope decision item

- `src/attachments/reporting.ts` still contains pre-existing unguarded `pa.amount` compatibility reads in payment-evidence reporting. That surface is not an inventory-movement writer/reader and is not needed for the opname or sales-return/refund critical path fixed here. It is nevertheless an EM10 runtime residual and should be owned by the attachment/payment-evidence lane (or Patrick may explicitly expand this lane). No inventory semantic ambiguity is hidden by this decision.

No other owner decision is required. In particular, no ambiguous legacy-data migration semantics were encountered in the inventory/refund paths: EM6-EM10 already certify exact movement, sale, payment, and drawer facts before retirement, so the fixed paths consume exact facts directly rather than inferring them from legacy data.

## TDD and regression evidence

- IA-6 was first changed from a defect probe (`assert.throws`) into the desired post-fix contract and reproduced red with `table movements has no column named qty`.
- After the opname fix it progressed to the second original defect, `no such column: pa.amount`.
- The IA-6 contract was then deepened to exercise EM10 end-to-end inventory/refund behavior:
  - exact opname movement insertion;
  - exact returnable-sale read model;
  - positive and negative standalone adjustments with authoritative exact input;
  - exact-input conflict rejection;
  - exact sale posting;
  - sellable cash refund creation/restock;
  - whole return reversal with exact inverse movement.
- During that red run, cash refund creation failed with `sale cash payment exact evidence unavailable`; this proved the additional drawer-payment blocker before `src/payments.ts` was fixed.
- The exact-input conflict assertion also failed before `postAdjust` was corrected, proving that exact adjustment input had previously been ignored.
- Focused post-fix runs currently green: IA-6, `tests/anti-fraud-scanner.test.ts` (12/12), typecheck, and exact-money static guard.
- Fresh final `npm run verify`: exit 0; typecheck clean; exact-money static guard clean (241 files scanned, 27 pre-existing baselined legacy debt entries); 1736/1736 tests pass, 0 fail.
