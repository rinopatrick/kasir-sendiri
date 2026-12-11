# EM-9 exact-money runtime authority cutover capability report

Status: implementation-lane capability only, lane-local/non-final migration version `903` (`v903-exact-money-em9-lane-local`). This is dormant capability evidence, not production cutover execution evidence. The lane-local number must be relocked/renumbered against integrated `main`; activation must run only in the approved serial quiet window after EM-7 verification.

## Parallel/sequential determination

EM-8 and EM-9 implementation slices are disjoint by design: EM-8 owns customer-credit/policy exactness and `ActionPolicyContext.amountMinor`; this lane did not modify those files or absorb that scope. EM-9 owns operational evidence writer/read cutover for movements, sale documents, payment allocations, drawer sessions, reminder outbox, fraud capture provenance, and compatibility projections. Therefore dormant implementation was parallel-safe.

Execution is not parallel-safe: activation is serially dependent on completed EM-7 verification, D7/D8 quiet-window evidence, and the one-writer integration lock. EM-8 runtime/schema integration must still be serialized by the integrator; this lane does not depend on EM-8 code artifacts for its tested movement/drawer/allocation/reminder paths, but final whole-system cutover cannot be declared complete until the EM-8-owned policy/customer-credit surfaces are integrated or explicitly sequenced.

## Built in this lane

1. `src/db/exact-money-em9-cutover.ts` adds explicit lane-local v903 migration capability. Ordinary startup does not run it. The migration creates dormant cutover control state plus immutable activation-report storage.
2. `activateExactMoneyAuthority` is a separate explicit owner/window operation. It fails closed without D7/D8 evidence, verified authentic backup evidence, passing restore-file drill evidence, matching zero-rejection EM-7 report hash, complete exact storage readiness, and sale formula consistency.
3. Activation is atomic: immutable report row plus control state flip commit together. Migration alone remains dormant.
4. When exact authority is active, movement insertion writes complete exact quantity, cost, sale unit-price, and discount-percent columns while preserving byte-compatible legacy shadow fields until EM-10.
5. Sale-document insertion writes `total_minor` in addition to tender/financed/change exact facts; payment allocation insertion writes `amount_minor`.
6. Drawer open/close writes exact opening/expected/counted/difference minor facts and exact legacy shadows. Exact input is authoritative when supplied and conflicts with legacy input fail closed.
7. Reminder outbox insertion writes `amount_minor` when the EM-6-expanded column exists; legacy REAL `amount` remains only a numeric shadow until EM-10.
8. New fraud sale-line capture reads exact item/list and movement cost evidence when authority is active. Existing fraud/refund evidence is not rewritten.
9. HTTP transfer and drawer boundaries now retain exact input evidence instead of reducing it to lossy numbers before the domain seam.
10. Legacy runtime behavior remains available while dormant; activation is feature/state gated, so this capability can integrate without automatically cutting over unmigrated databases.

## TDD evidence

Red phase: `tests/exact-money-em9-cutover.test.ts` initially failed because `src/db/exact-money-em9-cutover.ts` did not exist.

Green focused result: 5/5 passing. Covered behaviors:

1. v903 explicit migration is dormant and activation refuses missing D7/D8 evidence;
2. active exact authority writes complete exact sale document, allocation, movement, and fraud evidence;
3. purchase/transfer writer pairs persist exact quantity/cost;
4. drawer open/close persists exact facts and agreeing legacy shadows;
5. reminder outbox persists `amount_minor` and agreeing legacy shadow.

`npm run verify` passes: typecheck passes, exact-money static guard passes with the pre-existing ratchet baseline (no baseline regeneration or expansion), and the full suite passes 1449/1449 tests.

## Boundaries and known remainder

This lane deliberately did not modify EM-8-owned customer-credit policy internals. It did not rewrite immutable refund/fraud history, drop legacy columns, or implement EM-10 retirement. Legacy compatibility fields remain physically written and must agree exactly during the compatibility window.

The authoritative implementation proves the core writer cutover seam, but the final integration report must still inventory and verify every current-main reader surface before production activation, including backup verification behavior, all API projections, inventory valuation readers, browser smoke, multi-process writer rehearsal, and any EM-8-dependent policy/customer-credit exact behavior. Those are execution/integration gates, not silent completion claims.

## Execution-window remainder

1. Integrate/verify EM-6 and EM-7, retain the fresh post-EM-7 verification artifact and durable zero-rejection report hash.
2. Integrate or sequence EM-8-owned policy/customer-credit exactness according to the serial lock.
3. Stop POS writers, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, support/manual SQL, attachment jobs, refund/opname posting, and every other writer; record stopped-process evidence.
4. Produce fresh verified authentic backup and passing restore-file drill evidence.
5. Renumber/relock lane-local `903` against integrated `main` and establish the serial integration lock.
6. Run the dormant v903 migration explicitly, then invoke `activateExactMoneyAuthority` in the same approved window only after all readiness checks pass.
7. Post-commit rollback is restore of the verified pre-cutover backup plus continuity/replay analysis; never reverse-SQL rewriting of immutable history.
