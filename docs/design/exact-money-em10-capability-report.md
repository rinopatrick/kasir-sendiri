# EM-10 exact-money compatibility retirement capability report

Status: implementation-lane capability only, lane-local/non-final migration version `904` (`v904-exact-money-em10-lane-local`). This is dormant capability evidence, not production retirement execution evidence. The lane-local number must be relocked/renumbered against integrated `main`; retirement must run only in the approved serial quiet window after the owner accepts P5 timing and no-supported-consumer evidence.

## Built in this lane

1. `src/db/exact-money-em10-retirement.ts` adds explicit lane-local v904 migration capability. Ordinary `applyMigrations(db)` startup does not run it and does not create EM-10 state.
2. The v904 migration itself is non-destructive: it creates dormant retirement control state plus immutable retirement-report storage. Destructive cleanup is a separate explicit `executeExactMoneyEm10Retirement` operation.
3. Retirement activation fails closed before DDL unless EM-9 exact authority is active and locked to the supplied activation report hash, exact storage readiness is complete, a verified authentic backup row and passing restore-file drill row exist, and owner/P5 evidence references are supplied for read-retirement approval, no remaining supported consumer, audit/export archival, migration-report archival, strict static-guard evidence, D7/D8 quiet-window posture, and serial integration lock.
4. The retirement operation atomically rebuilds the affected mutable/evidence tables into exact-only shapes: `items`, `movements`, `sale_documents`, `payment_allocations`, `cash_sessions`, and `receivable_reminder_outbox_items`. Legacy numeric compatibility columns are removed while exact rows, ids, refs, timestamps, actor/device/idempotency evidence, reversal lineage, constraints, indexes, and immutable triggers are preserved.
5. The legacy REAL `movement_stock` projection is retired; `movement_stock_exact` remains the exact projection. `receivable_reminder_open_items` is recreated without legacy REAL `original_amount`/`outstanding_amount` casts while retaining exact minor fields.
6. EM-6 temporary staging tables are dropped only inside the same retirement transaction after explicit archive evidence references are required. Migration report metadata is retained.
7. Exact row preservation is hash-proven table-by-table before commit. Foreign-key check, exact sale formula, closed cash arithmetic, retired object absence, and staging absence are post-rebuild invariants. Failure rolls back the destructive rebuild atomically.
8. A strict final schema guard inside retirement rejects any money/quantity/percent-adjacent uncontrolled `REAL` affinity outside the explicitly controlled legacy columns being retired. This is a database final-state complement to the existing source static guard, not a replacement for it.
9. Durable evidence is written to both `exact_money_migration_reports`/`exact_money_migration_column_reports` and immutable `exact_money_em10_retirement_reports`; the control state flips to `retired` in the same transaction. In the column evidence, EM-10 rows are classified as `already_exact` rather than `converted`, because retirement preserves exact values while retiring legacy compatibility columns; this keeps the lane-wide count arithmetic partitioned rather than double-counting the same rows.
10. `exactMoneyEm10RetiredObjectHash()` exposes the deterministic retired-object manifest hash for owner handoff/evidence comparison.
11. A narrow schema-compatibility runtime seam now proves exact purchase and exact transfer movement writes can execute against the rebuilt schema without legacy movement columns. This is only a vertical storage seam: sale-document posting, drawer close/read models, server/client wire removal, scheduler/CLI, and accounting/report readers remain execution-integration work and are not falsely claimed complete.

## TDD evidence

Red phase: `tests/exact-money-em10-retirement.test.ts` initially failed because `src/db/exact-money-em10-retirement.ts` did not exist. A second red phase failed because uncontrolled moneyish `REAL` affinity was not yet rejected.

Green focused migration result: 4/4 passing. Covered behaviors:

1. v904 explicit migration is dormant, ordinary startup does not create it, and retirement refuses missing owner/P5 evidence;
2. retirement removes legacy numeric storage/projections/staging and preserves exact evidence atomically, including foreign-key and immutability evidence;
3. wrong EM-9 activation report hash refuses destructive cleanup before schema mutation;
4. uncontrolled moneyish `REAL` affinity fails closed before schema mutation.

Runtime red-green evidence: `tests/exact-money-em10-runtime.test.ts` first failed with `table movements has no column named qty` on the retired schema, then passed after the purchase/transfer exact-storage seam was added. The test proves exact scaled quantity/minor-cost values are written for purchase and transfer movements without legacy movement columns.

Final verification evidence on the committed lane diff: `npm run verify` passed typecheck, exact-money static guard, and the full test suite at 1464/1464 tests with 0 failures.

## Static guard status

`npm run check:exact-money-static` passes with the pre-existing ratchet baseline: 213 files scanned, 40 baselined legacy debt entries, zero unbaselined violations. This lane did not regenerate or expand the baseline.

Important boundary: because EM-10 is dormant capability and the approved compatibility window has not been execution-proven in this lane, legacy compatibility debt remains physically present in pre-retirement source/schema and therefore remains baselined. The strict zero-debt final-source state is an activation/execution gate after exact-only runtime integration, not a false claim made here.

## Evidence honesty boundary

Following adversarial round5 finding E1, the artifact hashes accepted by this library are schema-shaped evidence references, not byte-level artifact validation, freshness proof, or binding to a real maintenance window. The migration does verify the database-resident backup row, authenticity status, matching restore-file drill row, active EM-9 state, exact storage completeness, and exact invariants. It cannot prove that external artifact files exist or that writers actually stopped. The operator/integrator harness must perform byte-level artifact verification, freshness/window binding, writer-stop verification, and owner approval validation before calling `executeExactMoneyEm10Retirement`; otherwise the operation must not run.

## Runtime/server/client boundary

This lane implements the destructive retirement capability, exact-only final schema shape, and a narrow purchase/transfer storage-compatibility proof. It does not execute production retirement and does not falsely claim that all current-main server/client/scheduler/CLI consumers are already exact-only. In particular, sale-document posting, drawer open/close/read projections, accounting/report readers, server response builders, client payload removal, reminder scheduler/CLI behavior, backup verification behavior, and EM-8-owned policy/credit surfaces still require integrated exact-only verification before the destructive operation may run. The purchase/transfer seam also still uses a bounded numeric adapter for pre-existing journal interfaces; it proves schema compatibility, not removal of every internal numeric adapter. P5 execution remains blocked until usage evidence proves no supported consumer remains, exact-only runtime integration is verified across every reader/writer surface, browser/runtime smoke passes, and the owner approves timing. This follows D2: delaying retirement is safe; reinstating removed compatibility would require a new explicit decision.

## Backup/rollback and hard constraints

- No production data or production execution was touched.
- The backup module was not modified.
- No push, merge, PR, or `main` mutation was performed.
- Post-commit rollback posture remains restore of the verified pre-retirement backup plus continuity/replay analysis under D8; there is no reverse-SQL rewrite of immutable evidence.
- Fresh verified backup and passing restore-file drill immediately before retirement remain mandatory execution-window gates.

## Execution-window remainder

1. Renumber/relock lane-local `904` against integrated `main` and establish the serial integration lock.
2. Integrate/verify exact-only runtime behavior across server, client, scheduler, CLI, backup verification behavior, inventory valuation readers, API projections, browser smoke, multiprocess writer rehearsal, and EM-8-owned policy/customer-credit surfaces.
3. Produce usage evidence proving no supported legacy consumer remains; obtain explicit owner P4/P5 timing approval.
4. Produce fresh semantic-count export, verified authentic backup, passing restore-file drill, audit/export archive evidence, migration-report archive evidence, strict static-guard evidence, stopped-process list, two-process rehearsal, continuity procedure, owner downtime acceptance, and serial-lock artifacts; validate them byte-level and bind them to the execution window.
5. Stop POS writers, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, support/manual SQL, attachment jobs, refund/opname posting, and every other writer.
6. Run v904 migration explicitly, verify dormant state, then invoke `executeExactMoneyEm10Retirement` in the same approved window only after every gate passes.
7. Run post-retirement exact-only contract tests, static guard in zero-debt final mode, restore drill, browser/runtime verification, semantic-count reconciliation, and owner acceptance review before handoff.
