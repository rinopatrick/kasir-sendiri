# EM-6 exact-money migration capability report

Status: implementation-lane capability only, lane-local/non-final migration version `901` (`v901-exact-money-em6-lane-local`). This is not production migration execution evidence and the number must be relocked/renumbered against `main` by the integrator.

## Built in this lane

1. `src/db/exact-money-em6-migration.ts` implements explicit owner-triggered EM-6 migration capability through `runExactMoneyEm6Migration`; ordinary `applyMigrations(db)` startup does not run it. Shared deterministic scan/conversion/hash machinery lives in `src/db/exact-money-conversion.ts` rather than in the copy-only rehearsal module.
2. Additive exact columns: `items.price_minor`, `cash_sessions.opening_float_minor/expected_cash_minor/counted_cash_minor/difference_minor`, and `receivable_reminder_outbox_items.amount_minor`.
3. Deterministic mutable conversion for items (`integer scale-0 rupiah` -> minor units) and reminder outbox legacy money using fail-closed exact decimal conversion. Completeness is checked before commit.
4. `cash_sessions` base rows are never direct-updated; all rows are staged instead because the v18 closed-session trigger blocks ordinary mutation.
5. 100% staging coverage is enforced for movements, sale documents, payment allocations, and cash sessions, preserving ids, refs, timestamps, actor/device/idempotency evidence, deterministic source legacy extraction values, source row hashes, exact output hashes, null semantics, and conversion status.
6. Existing movement `qty_scaled`/`unit_cost_minor` values are preserved and must agree exactly with deterministic legacy conversion; mismatch fails closed. Existing v14 sale split facts are copied and complete-set/formula/bounds validated. Fraud payment exact evidence is used only as corroborating evidence; conflicts fail closed.
7. Migration metadata tables record slice id, schema versions, row/column counts, source/target hashes, rejected-row shape, actor/process, precondition evidence hash, report hash, and timestamp. Report and column-evidence rows are durable migration evidence: once committed they are insert-only through immutable update/delete triggers, and the backup lane requires those triggers to be present as unconditional aborting triggers rather than merely sharing a trigger name.
8. Dirty REAL handling follows D6: no rounding or auto-cleansing; non-representable values throw `ExactMoneyEm6MigrationError` with deterministic row-level report and the transaction rolls back before DDL.
9. D7/D8 evidence is fail-closed before DDL: verified authentic backup row, passing restore-file drill row, and explicit artifact hashes for semantic snapshot, maintenance attestation, stopped process list, two-process writer rehearsal, continuity procedure, owner downtime acceptance, and serial integration lock.
10. Focused tests also cover valid v14 exact-sale preservation plus partial/contradictory exact-sale and conflicting fraud-payment corroboration failures.
11. Migration runner support in `src/db/schema.ts` now permits explicit lane-local migration steps at versions `>=90`; final contiguous numbering behavior below `90` is unchanged.
12. Tests in `tests/exact-money-em6-migration.test.ts` cover green conversion/staging, dirty-float rollback, exact/legacy mismatch, missing/unverified precondition refusal, and no automatic startup migration.

## Preconditions evidence status

| Precondition | Status in current main/worktree | Execution consequence |
|---|---|---|
| EM-0 semantic snapshot script | Present: `scripts/em0-semantic-snapshot.ts` and deterministic test evidence. | Must be rerun fresh immediately before execution. |
| EM-0 backup-create and restore-file drill scripts | Present: `scripts/em0-rehearse-backup-create.ts`, `scripts/em0-verify-restore-file.ts`, covered by `tests/exact-money-em0-rehearsal.test.ts`. | Necessary rehearsal evidence only; not sufficient production-window evidence. |
| Backup substrate | Present in schema v19 with immutable verification, protected-copy, and custody evidence tables. | Production backup/copy evidence still must be freshly produced and referenced in EM-6 preconditions. |
| Two-process startup/writer and scheduler block rehearsal | Present as rehearsal coverage in `tests/exact-money-em5-rehearsal.test.ts`. | Must be repeated/evidenced for the actual execution window. |
| Fresh production-like verified backup immediately before slice | Not met in this lane; no production data was touched. | Blocking execution-window gate. |
| Fresh passing restore-file drill immediately before slice | Not met in this lane; no production restore/drill was executed. | Blocking execution-window gate. |
| Quiet window: POS writes, reminder scheduler/CLI, backup scheduler/copy, restore operations, manual SQL/support/posting processes stopped | Not executed in this lane. | Blocking execution-window gate; attestation/hash evidence required before DDL. |
| One writer / serial integration lock | Not execution-proven here. | Integrator must reconfirm no parallel runtime/schema lane and supply lock evidence. |
| Semantic-count export, continuity/replay procedure, owner downtime acceptance | Scripts/backup continuity structures exist, but no fresh execution-window artifacts exist here. | Blocking execution-window artifacts. |
| Production backup/restore activation gates | Not waived; readiness docs state production activation/restore posture remains incomplete. | Must remain an external owner/integrator gate. |

## Backup-lane evidence coherence boundary

The backup lane treats EM-6 report content as coherence evidence, not as cryptographic proof against a host attacker. While the database remains at the EM-6 lane schema, the classifier re-runs the deterministic scan over the frozen dual-write state and compares the stored column counts, source hashes, target hashes, row count, and report hash with the recalculated values. Count arithmetic must partition each scanned row exactly once (`scanned = converted + alreadyExact + nullPreserved + rejected + ownerCorrected`); owner-corrected rows are a distinct provenance category rather than a second conversion outcome.

After later slices rebuild the dual-write tables, the original EM-6 scan inputs are no longer fully reconstructible from live state. Those lanes therefore validate the EM-6 row as chained durable evidence through immutability, schema transitions, arithmetic, and hash-chain linkage rather than pretending that a migration-time report is a continuously recomputing anti-tamper proof. A database produced by an older pre-durability lane that lacks the immutable triggers is not canonical execution evidence; regenerate the chain from the verified pre-slice backup instead of editing evidence rows forward.

## Execution-window remainder

1. Renumber `901` to the final next migration number locked against integrated `main` only at merge/execution preparation.
2. Produce fresh pre-slice semantic-count export and verified backup; run and record a passing restore-file drill against the correct app/schema pair.
3. Drain/stop all writers, including POS, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, support/manual SQL, attachment backfills/reporting jobs, refund/opname posting, and any posting-route caller; record the stopped process list.
4. Repeat two-process startup/writer rehearsal, establish one-writer/serial-integration lock, and record owner downtime/continuity acceptance.
5. Invoke `runExactMoneyEm6Migration` explicitly with those artifact references. Do not run it automatically on boot.
6. After commit, retain the post-EM-6 verification artifact before any EM-7 work. Post-commit rollback remains restore verified pre-EM-6 backup plus continuity/replay analysis; never reverse-SQL immutable financial evidence.

## Boundaries observed

No backup module or fraud-domain implementation was modified. Fraud payment evidence is only read as corroborating migration evidence. No production migration was executed, no runtime authority switched, no legacy column/table was dropped, and no production data was touched.
