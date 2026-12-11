# EM-8 exact-money customer-credit and authorization-policy capability report

Status: implementation-lane capability only, lane-local/non-final migration version `903` (`v903-exact-money-em8-lane-local`). This is not production migration execution evidence. The number must be relocked/renumbered against integrated `main` by the integrator before any owner execution window.

## Built in this lane

1. `src/db/exact-money-credit-policy-migration.ts` implements explicit owner-triggered EM-8 capability through `runExactMoneyEm8Migration`; ordinary `applyMigrations(db)` startup remains dormant and stops at the base schema version.
2. The capability is hash-locked to a completed EM-7 lane-local schema `902` report with zero rejected rows. It also requires the same D7/D8 backup, restore-file-drill, writer-drain, continuity, owner-downtime, and serial-lock artifact evidence pattern established by EM-6/EM-7. Missing or mismatched evidence fails closed before destructive DDL.
3. Customer-credit amount columns are rebuilt from canonical integer `TEXT` to SQLite `INTEGER` without scale conversion, rounding, cleansing, or reinterpretation: digits are preserved exactly as owner-certified scale-2 sen under D5. Noncanonical or SQLite-int64-nonrepresentable values fail closed before DDL.
4. Rebuilt customer-credit tables preserve policy lineage/version fields, evaluation ids/hashes/input/output JSON, actor/device/location/timestamp evidence, and the immutable no-update/no-delete evaluation triggers. Row-count and normalized semantic row hashes are compared before report success.
5. `auth_policy_rules` gains additive exact threshold storage (`limit_value_minor` plus `limit_value_exact_contract`) while preserving the legacy `limit_value` text as evidence. No automatic multiplication by 100 or other legacy reinterpretation is performed.
6. Every active amount-based legacy rule must have a complete owner-certified mapping before migration: rule id, exact legacy text, legacy interpretation, exact minor value, certifying actor, evidence hash, and approval reference. Missing, mismatched, malformed, duplicate, or unknown mappings fail closed before DDL. Mapping rows are immutable audit evidence.
7. After migration, active amount rules without certified exact representation fail closed in policy evaluation. Inactive unmapped legacy rules cannot be activated through the ordinary admin writer. New post-migration rules are written directly with certified scale-2 exact representation; ordinary pre-migration behavior remains unchanged while the capability is dormant.
8. `ActionPolicyContext.amountMinor` now accepts only bigint or canonical non-negative integer text. JavaScript numbers are rejected rather than saturated. Accounting journal/cutover/drawer policy call sites now pass bigint directly, and sale price-override magnitude computation returns unbounded bigint instead of clamping at `Number.MAX_SAFE_INTEGER`.
9. Exact policy comparisons use bigint end-to-end and cover equality and strict `gt` boundary semantics. Legacy pre-migration rules continue to use their preserved legacy threshold column; certified post-migration rules use `limit_value_minor`, never an implicit factor-100 interpretation of `limit_value`.
10. Pending/approved approval artifacts crossing the exact payload boundary require explicit owner-certified transition coverage. The migration expires the original active artifact without rewriting its payload/hash, records immutable transition evidence, and can reissue a fresh payload-validated pending approval at payload version `2` with preserved requester evidence. Consumed, expired, cancelled, revoked, or otherwise historical payloads are never rewritten.
11. New approval requests use payload version `2` only after exact threshold storage exists. Consumption accepts both version `1` and `2` shapes so pre-migration operations remain compatible; migration invariants require no active version-1 artifacts after EM-8.
12. Customer-credit runtime reads amount columns through exact text projection (`CAST` at the SQLite boundary) and writes canonical wire strings as bigint only when migrated INTEGER storage is present. Before migration the same service writes canonical integer text. Wire/input/output JSON remains canonical decimal integer text; JSON numbers remain forbidden.
13. The customer-credit money contract is now explicitly marked scale-2 sen under owner decision D5, with storage status documenting that EM-8 capability exists but production execution is still pending the owner window.
14. The stale static-guard baseline entry for accounting policy `Number.MAX_SAFE_INTEGER` saturation was removed because that debt is fixed. No backup module or attachment integration code was changed.

## Verification evidence in this lane

Focused EM-8 tests cover:

1. successful lane-local migration to schema `903`, report persistence, foreign-key success, zero rejected rows, and dormant non-execution through ordinary startup;
2. exact `TEXT` to `INTEGER` conversion for global/tier/customer policies and evaluation proposed/projected amounts, including values beyond JavaScript safe integer range;
3. preservation of evaluation hashes, input/output JSON, actor/device/location evidence, versions, and immutable evaluation triggers;
4. owner-certified threshold mapping persistence, exact bigint comparison at equality/one-sen/huge-value boundaries, and a factor-100 probe proving no implicit legacy reinterpretation;
5. fail-closed behavior for missing/mismatched/malformed mappings, out-of-range customer-credit integer text, incomplete approval transition coverage, wrong EM-7 hash lock, and active unmapped rules;
6. approval expire/reissue behavior without rewriting consumed/historical payload evidence;
7. post-migration customer-credit runtime exact integer storage round-trips while canonical wire/input/output strings remain unchanged;
8. post-migration policy writer certification of new rules and blocking activation of inactive unmapped legacy rules;
9. pre-migration `amountMinor` rejection of JavaScript numbers and exact bigint/string behavior beyond safe integer range.

Regression-focused runs also passed for approval sale integration, customer-credit HTTP/service behavior, identity permission/policy evaluation, and the full exact-money static guard. Final full verification output is recorded below.

## Final verification

```text
npm run verify
> typecheck: tsc --noEmit — pass
> exact-money static guard: ok (211 files scanned, 40 baselined legacy debt entries)
> tests: 1454 total, 1454 pass, 0 fail, duration_ms 43877.2108
```

## Preconditions evidence status

| Precondition | Status in current lane | Execution consequence |
|---|---|---|
| EM-7 migration completed and verified at lane-local schema `902` | Capability exists in tests only; no production execution has occurred. | Blocking execution-window gate. |
| EM-7 report hash lock with zero rejected rows | Enforced by EM-8 capability. | Must use the fresh execution-window EM-7 report hash. |
| Fresh verified authentic pre-rebuild backup | Not produced in this lane; no production data was touched. | Blocking execution-window gate. |
| Fresh passing restore-file drill for that backup | Not executed in this lane. | Blocking execution-window gate. |
| Semantic snapshot, maintenance attestation, stopped-process list, two-process writer rehearsal, continuity procedure, owner downtime acceptance, and serial integration lock artifact hashes | Interfaces are enforced as explicit precondition evidence, but no production-window artifacts exist here. | Blocking execution-window artifacts. |
| Customer-credit export review and digit-preservation certification under D5 | Required as explicit precondition artifact hashes. | Must be produced by owner before execution; not waived. |
| Active policy-rule export/certified mapping artifact and pending-approval export artifact | Required as explicit precondition artifact hashes; rule mappings additionally require complete row-level evidence. | Blocking execution-window artifacts. |
| Quiet exclusive destructive window | Not executed in this lane. | EM-8 must remain exclusive; no parallel runtime/schema lane may write during execution. |

## Execution-window remainder

1. Renumber/relock `903` to the final migration number only when the integrator prepares the actual execution sequence against integrated `main`.
2. Complete and verify EM-7 first, retain its durable post-commit report, and supply that report hash to EM-8.
3. Produce a fresh verified authentic backup and passing restore-file drill for the EM-8 window according to the approved owner-window plan.
4. Drain/stop every writer and establish the one-writer/serial-integration lock before invoking `runExactMoneyEm8Migration` explicitly. Do not run it automatically on boot.
5. Owner must produce the customer-credit export review/digit-preservation certification, active policy export/mapping evidence, and pending-approval export/transition certification. Any missing artifact stops the slice.
6. After commit, verify the migration report, column reports, policy mapping rows, approval transition rows, foreign keys, and runtime smoke evidence before enabling dependent writer cutover work. Post-commit rollback is restore of the verified pre-rebuild backup plus continuity/replay analysis, never reverse-SQL rewriting.

## Boundaries observed

No production migration was executed, no production data was touched, no backup module behavior was changed, no attachment integration behavior was changed, no legacy customer-credit/policy text column was dropped, no consumed/historical approval payload was rewritten, and no automatic runtime startup migration was added. EM-9 remains responsible for broader exact writer/read cutover; EM-10 remains responsible for legacy compatibility retirement.
