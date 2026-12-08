# 0017 — Exact-money migration execution owner decisions (D1–D8)

Status: approved by owner delegation ("ya migrasi exact", production-grade posture), 2026-04-14.
Authority: answers §7.2 of `docs/design/exact-money-migration-execution-plan.md`. ADR 0014 remains authoritative for scale semantics; decision 0016 already closed D9 (IDR display). Every answer adopts the plan's conservative production-grade recommendation verbatim; deviations are noted explicitly.

## D1 — exact endpoint field names/wire contract freeze

**Approved: the §2.3 matrix as written.** Exact fields use canonical decimal/minor strings consistent with existing `*Minor` accounting strings. No parallel invented contracts.

## D2 — compatibility window and hard version floor

**Approved: shortest evidence-based window.** Exact client ships first; one full operational reconciliation cycle is observed; then write cutoff. Read retirement only after no supported consumer remains. Shims are bounded and explicitly enumerated; delaying retirement phases is safe, reinstating removed compatibility requires a new decision.

## D3 — posting idempotency cross-deploy rule

**Approved: version/expire at a drained maintenance boundary.** Old numeric-shape idempotency records are never hash-translated. Cross-shape retries fail closed for operator reconciliation. Cutover happens only with writers stopped.

## D4 — legacy policy threshold provenance/mapping

**Approved: manual certified mapping for every active rule.** No automatic ×100. Inactive unmapped rules cannot activate. Mapping evidence is recorded as audit data before EM-8 executes.

## D5 — XG-6 customer-credit v13 provenance/representation

**Approved: digit preservation as certified scale-2 sen, contingent on export review at execution time.** Strengthening context: customer-credit has not carried production financial meaning (pre-production module, no production UI wired), so the digits' provenance is test/dev-only. The export review step is NOT waived — EM-8 must still produce the export artifact and the owner certification record. Representation becomes INTEGER either way.

## D6 — REAL cleansing policy

**Approved: fail closed by default.** Non-representable REAL values block migration with a rejected-row report; correction is manual, evidence-backed, and audited. Rounding only as a narrow explicit exception after profiling, never silent.

## D7 — migration execution mode

**Approved: explicit owner-triggered maintenance window.** POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, and restore operations are stopped. One writer process. Two-process startup/writer rehearsal required before production cutover. No automatic on-boot migration for exact schema slices.

## D8 — backup-restore-only rollback acceptance

**Approved with full preconditions.** Owner accepts: downtime window, continuity markers, replay analysis, and NO reverse SQL downgrade against immutable evidence — conditional on pre-slice verified backup, restore-file drill evidence, documented replay/continuity procedure, and semantic-count exports. Any missing precondition stops the slice.

## Standing constraints reaffirmed

- Runtime/schema implementation of exact-money slices is strictly serial — the orchestrator must confirm no parallel runtime/schema lane is active before any EM implementation slice starts.
- Lane-local migration numbers are non-final; final numbering locks against main at integration time.
- Historical immutable rows are never repaired in place.
- Production migration additionally remains blocked by external activation gates (backup/restore production activation per ADR 0013 readiness work) — this decision does not waive them.
