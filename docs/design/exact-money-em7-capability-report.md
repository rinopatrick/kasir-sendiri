# EM-7 exact-money immutable-evidence rebuild capability report

Status: implementation-lane capability only, lane-local/non-final migration version `902` (`v902-exact-money-em7-lane-local`). This is not production migration execution evidence and the number must be relocked/renumbered against integrated `main` by the integrator before any execution window.

## Built in this lane

1. `src/db/exact-money-em7-migration.ts` implements explicit owner-triggered EM-7 rebuild capability through `runExactMoneyEm7Migration`; ordinary `applyMigrations(db)` startup does not run it.
2. The capability is hash-locked to a completed EM-6 lane-local schema `901` report with zero rejected rows. Missing or mismatched precondition evidence fails closed before destructive DDL.
3. EM-7 reads EM-6 staging rows and validates their source-row and exact-output hashes. It does not silently reconvert or cleanse legacy REAL values.
4. `movements` is rebuilt with complete signed `qty_scaled`, preserved valid `unit_cost_minor`, and complete nullable exact `unit_price_minor`/`discount_percent_scaled` evidence. Movement ids, refs, timestamps, actor/device/idempotency keys, reversal links, notes, and legacy REAL compatibility evidence are preserved.
5. `sale_documents` is rebuilt with `total_minor` plus canonical exact split facts `total_tendered_minor`, `total_financed_minor`, and `change_minor`. Every row carries explicit `split_provenance` (`existing_v14_exact`, `legacy_reconciled_inference`, or `owner_corrected`) and owner corrections carry their canonical artifact hash. Legacy-compatible inference is therefore labelled as inference rather than presented as observed exact evidence; conflicts between v14 exact facts and legacy compatibility projection require owner decision evidence.
6. Sale validation enforces the frozen formula, non-negative bounded change, and channel-aware reconciliation: monetary allocations must equal monetary tender and financing allocations must equal financed minor. Monetary/financing classification is derived from the `payment_channels` metadata snapshot (`creates_receivable` cross-checked against combination-policy role/monetary metadata), not from a hard-coded `customer_credit` literal; the policy snapshot hash is committed into the EM-7 report checksum.
7. `payment_allocations` is rebuilt with `amount_minor` while preserving allocation ids, sale refs, channels, banks, idempotency keys, timestamps, and legacy amount evidence.
8. `cash_sessions` is rebuilt rather than direct-updated because the v18 closed-session trigger blocks ordinary mutation. Exact opening/expected/counted/difference facts are populated and closed rows are validated arithmetically.
9. Closed cash-session exact expected cash is reconciled against the same drawer-effect semantics used by the payment domain: exact sale tenders with fraud-posted drawer overrides, sale change, counter receivable payments and reversals, refund drawer cash-out, and sales-return reversal effects.
10. Dependent views, indexes, and immutable triggers are dropped/recreated in dependency order inside one migration transaction. `movement_stock_exact` becomes the complete exact projection while legacy `movement_stock` remains a compatibility projection until EM-10.
11. The cash-session close trigger protects exact opening evidence and refuses legacy-only close transitions that omit exact expected/counted/difference facts. The rebuilt table also has a database-level closed-row CHECK invariant requiring exact expected/counted/difference non-null and `counted_cash_minor - expected_cash_minor = difference_minor`.
12. Post-rebuild checks include exact sale formula, channel-aware allocation reconciliation, closed cash arithmetic, complete movement quantities, dependent fraud/sales-return/inventory lineage, drawer reconciliation, and a clean `PRAGMA foreign_key_check`.
13. Rebuilt-row hashes are recomputed from final tables and compared with the validated rebuild plan before report success. Migration report and column-report rows are written only after all invariants pass.
14. Journal rows are not rewritten. Focused fixture assertions compare journal count and ordered payload hashes before/after rebuild.
15. Failure before commit uses transaction rollback. No reverse SQL rewrite of immutable rows is provided; post-commit rollback remains restore of the verified pre-rebuild backup plus continuity/replay analysis.
16. The exact-money static guard baseline contains twelve narrowly scoped entries for legacy REAL column DDL inside this migration file only. Those columns are owner-approved compatibility evidence physically preserved until EM-10; they are not new semantic authority.

## Verification evidence in this lane

Focused tests cover:

1. successful lane-local rebuild, exact values, stock projections, sale split facts, allocation exactness, cash exact facts, dependent fraud/return/inventory lineage, immutable triggers, journal non-rewrite, and clean foreign keys;
2. no automatic execution during ordinary schema startup;
3. unreconciled closed cash-session drawer evidence with atomic rollback;
4. rollback after post-rebuild dependent-lineage/foreign-key invariant failure, including schema/object restoration;
5. exact evidence protection during the single open-to-close cash-session transition, including refusal of legacy-only exact-incomplete close;
6. missing fresh backup/restore-drill evidence and EM-6 hash-lock mismatch refusal;
7. separate monetary-tender versus financing allocation reconciliation, so compensating allocation errors cannot cancel each other;
8. byte-level canonical precondition artifacts: stale backup evidence outside the approved execution window is rejected before DDL;
9. explicit split provenance rows and owner-corrected conflict evidence;
10. non-default financing channels and payment-channel metadata mismatch failure; and
11. rejection of later cash-session closes whose exact arithmetic violates `counted - expected = difference`.

Mutation-sensitive behavior was exercised during development by reverting the allocation reconciliation guard and observing the expected reconciliation failure, then restoring the source.

## Preconditions evidence status

| Precondition | Status in current main/worktree | Execution consequence |
|---|---|---|
| EM-6 migration completed and verified at lane-local schema `901` | Capability exists; no production execution has occurred. | Blocking execution-window gate. |
| EM-6 report hash lock with zero rejected rows | Enforced by EM-7 capability. | Must use the fresh execution-window EM-6 report hash. |
| Fresh verified authentic pre-rebuild backup | Not produced in this lane; no production data was touched. | Blocking execution-window gate. |
| Fresh passing restore-file drill for that backup | Not executed in this lane. | Blocking execution-window gate. |
| Semantic snapshot, maintenance attestation, stopped-process list, two-process writer rehearsal, continuity procedure, owner downtime acceptance, and serial integration lock canonical artifacts | The migration now reads artifact bytes, verifies sha256 byte hashes, validates artifact kind/format/body semantics, binds installation/schema/app/backup/window, checks the live semantic snapshot exactly, enforces writer-stop/backup/drill ordering, and hashes the validated evidence set into the migration report. No production-window artifacts exist in this lane. | Blocking execution-window artifacts. |
| Quiet exclusive destructive window | Not executed in this lane. | EM-7 must remain exclusive; no parallel runtime/schema lane may write during execution. |

## Execution-window remainder

1. Renumber/relock `902` to the final migration number only when the integrator prepares the actual execution sequence against integrated `main`.
2. Complete and verify EM-6 first, retain its post-commit verification artifact, and supply its durable report hash to EM-7.
3. Produce a fresh verified authentic pre-rebuild backup and passing restore-file drill inside the same approved execution window. The backup must be schema/app/installation bound to the EM-6 lane-local state, and the drill must be fresh for that exact backup. Artifact files must be canonical JSON evidence whose byte hashes match the supplied references; self-attested hex strings are not accepted.
4. Drain/stop POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, support/manual SQL, attachment jobs, refund/opname posting, and every other writer; record repeated quiet-window evidence before the semantic snapshot and fresh backup. The execution window is bounded (currently at most 24 hours) and the migration invocation itself must occur inside it.
5. Establish the one-writer/serial-integration lock and invoke `runExactMoneyEm7Migration` explicitly. Do not run it automatically on boot.
6. After commit, keep the post-EM-7 verification artifact before EM-9 writer cutover. Post-commit rollback is restore of the verified pre-rebuild backup plus continuity/replay analysis, never reverse-SQL rewriting.

## Boundaries observed

No runtime writer authority was switched, no production migration was executed, no production data was touched, no journal rows were rewritten, no legacy REAL column/table was dropped, and no backup/fraud domain implementation was changed. EM-9 remains responsible for exact writer/read cutover; EM-10 remains responsible for legacy compatibility retirement.
