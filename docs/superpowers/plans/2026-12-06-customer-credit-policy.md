# Customer Credit Policy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementation in this lane is serial in the main lane; no writing subagents.

**Goal:** Implement the backend foundation of `customer-credit-policy` from `docs/specs/2026-12-03-customer-credit-policy.md` without inventing receivables-core, pricing, loyalty, tax, reminder delivery, payment allocation, or customer auto-merge.

**Architecture:** Additive SQLite migration v12 plus a focused `src/customer-credit/` module: pure deterministic policy resolution/evaluation, a permission-aware application service with atomic audit writes, thin permissioned HTTP routes, and conservative deterministic duplicate warning/manual merge primitives. Projected receivable exposure is an explicit adapter input because receivables-core does not exist.

**Tech Stack:** Node 26 TypeScript, `node:sqlite`, node:test, existing identity-access authorization/audit, no new runtime dependency.

## Global Constraints

- Exact local main base `40dd176bf14e79547f9ee3e6ada797403617a625`; do not merge, push, or create PR.
- Base schema v11 is immutable. Add local `MIGRATION_0012`; branch schema assertion becomes 12. Orchestrator renumbers at integration.
- TDD red-green-refactor for every new behavior. `npm run verify` must remain green; `npm run build` only if client changes.
- No invisible modes. Unknown/invalid enum or lifecycle state fails closed.
- `credit_enabled=false` is a hard stop. Manual hold V1 is block-only. Cash sale/payment posting is not implemented here and is never blocked by this module.
- Limit trigger is strict `projected > limit`; equality remains allowed. Null global means unused/unlimited; zero is literal.
- Resolution is per field global → tier → customer and output carries lineage evidence.
- Amounts use exact minor-unit decimal text at service/API boundaries, never float money.
- Receivables-core does not exist. Evaluation accepts explicit projected exposure input. Race-free document insertion/locking is a receivables-core integration obligation, not faked here.
- Master/policy/hold/config/merge changes write old→new audit atomically through identity-access.
- Contact persons optional. Default customer tier `umum`; default credit disabled. `unverified` is informational and does not auto-block.
- No auto-merge/destructive delete. Manual merge is conservative and preserves canonical credit policy in this slice.

## File Structure

**New files**
- `src/db/customer-credit-migration.ts` — additive v12 DDL and seed rows.
- `src/customer-credit/types.ts` — public domain contracts.
- `src/customer-credit/policy.ts` — pure resolution, overdue calculation, duplicate normalization/scoring, deterministic evaluation.
- `src/customer-credit/store.ts` — row mapping/persistence helpers.
- `src/customer-credit/service.ts` — permission-checked customer/type/tier/policy/hold/evaluate/merge application service.
- `src/server/customer-credit-routes.ts` — thin HTTP adapters and route definitions.
- Focused tests: schema, policy evaluation, service/audit, HTTP permission, duplicate/merge.

**Modified files**
- `src/db/schema.ts` — import/apply v12 and set `SCHEMA_VERSION = 12`.
- `src/identity/permission-registry.ts` — activate/register customer permissions, routes, internal surfaces.
- `src/identity/authorization.ts` — explicit role seed additions.
- `src/server/http.ts` — compose customer-credit routes.
- Existing permission/schema tests — update exact registry/schema assertions and add coverage.

## Interfaces

### Core types

- `LimitDimension = 'max_outstanding_amount' | 'max_open_document_count' | 'max_overdue_days'`
- `EnforcementAction = 'allow' | 'warn' | 'block'`
- `OverrideMode = 'inherit' | 'unlimited' | 'value'`
- `CustomerStatus = 'active' | 'inactive' | 'archived' | 'merged'`
- `CustomerSource = 'admin' | 'cashier_inline' | 'migration_import'`
- `VerificationStatus = 'unverified' | 'verified'`
- `CreditDecision = 'allowed' | 'warned' | 'blocked' | 'override_required'`

### Evaluation input/output

`evaluateProjectedCredit(policy, input)` consumes:

- resolved/effective policy evidence;
- `proposedFinancedAmountMinor` decimal text;
- `transactionDate`, `dueDate` ISO business dates;
- explicit `openDocuments: [{ documentId, dueDate, outstandingAmountMinor }]`;
- source document hash/payload reference.

It returns decision, per-dimension effective limit/action/lineage, projected amount/count, current max overdue days, human-readable reasons, `approvalCanOverride`, policy hash, and input hash. It is pure and deterministic; persistence/audit is done by the service adapter.


## Exact-money provisional contract (orchestrator update)

Customer-credit money fields ending in `Minor` are exact integer-unit values, but this lane intentionally does **not** decide whether `minor` means scale-2 sen or scale-0 whole rupiah. That canonical scale remains an owner gate from `docs/design/exact-money-migration-plan.md`.

Contract for this branch:

- wire values are canonical decimal integer strings (for example `"125000"`), never raw JSON numbers;
- internal arithmetic uses `bigint` exact integer arithmetic only;
- v12 stores money limits/evidence as canonical integer SQLite `TEXT` as an exact-safe provisional representation; this is not a declaration that TEXT is the final canonical storage type;
- parsing/validation is isolated in `src/customer-credit/money.ts`; formatting/conversion is outside this module;
- the module performs no scale conversion, multiplication, division, rounding, or float/REAL arithmetic;
- configured limits and projected exposure are comparable only when the caller supplies them in the same external integer unit. Receivables-core must adopt the owner-decided canonical scale before this contract hardens;
- `GET /api/customer-credit-money-contract` exposes the same provisional metadata to API consumers.

Any future migration to canonical SQLite integer minor units must happen only after the owner scale decision and must preserve exact values without implicit factor-100 conversion.

## Tasks

### Task 1: Migration v12 and schema contract

**Files:** create `src/db/customer-credit-migration.ts`; modify `src/db/schema.ts`; create `tests/customer-credit-schema.test.ts`; modify `tests/identity-schema.test.ts`.

- [ ] Red: tests assert schema version 12, exact customer/type/tier/policy/hold/evaluation/merge tables, seed `individual`, `organization`, `umum`, default global due days 10, default credit disabled, immutable hold/evaluation append-only triggers, tri-state CHECKs, and foreign keys.
- [ ] Green: implement additive migration and wire `MIGRATION_0012` without editing v1-v11.
- [ ] Run focused test, then commit.

### Task 2: Pure policy resolution and deterministic evaluation

**Files:** create `src/customer-credit/types.ts`, `src/customer-credit/policy.ts`; create `tests/customer-credit-policy.test.ts`.

- [ ] Red: matrix tests prove per-field global→tier→customer resolution, inherit/unlimited/value, zero literal, due-days lineage, overdue whole-day calculation, strict `>` equality boundary, block dominance, warn semantics, credit-disabled/manual-hold priority, invalid state fail-closed, deterministic hashes.
- [ ] Green: implement pure types/resolver/evaluator only.
- [ ] Run focused test, then commit.

### Task 3: Permission registry and role seed contract

**Files:** modify `src/identity/permission-registry.ts`, `src/identity/authorization.ts`, `tests/identity-permissions.test.ts`, `tests/permission-coverage.test.ts` as needed.

- [ ] Red: tests expect active permissions: `customer.read`, `customer.create_inline`, `customer.manage`, `customer.credit_policy.read`, `customer.credit_policy.manage`, `customer.credit_config.manage`, `customer.credit_audit.read`, `customer.merge`, and existing `customer.credit_hold.write`; route/internal-surface coverage exact.
- [ ] Green: register permissions/routes/surfaces. Owner receives all automatically; explicit seed additions: cashier gets `customer.read` + `customer.create_inline`; admin gets operational customer master/policy read-write but not `customer.merge` or `customer.credit_audit.read` unless later owner decision changes it.
- [ ] Run focused tests, then commit.

### Task 4: Customer master, contacts, policy config, hold service

**Files:** create `src/customer-credit/store.ts`, `src/customer-credit/service.ts`; create `tests/customer-credit-service.test.ts`.

- [ ] Red: service tests cover create admin/inline defaults, code uniqueness, type/tier validation, contact primary invariant, update audit old→new, tri-state policy writes, global/tier config audit, hold set/change/unset block-only with reason and valid-until, permission denials, atomic rollback when audit insert fails.
- [ ] Green: implement store/service serially using `transacted` and `writeAuditEvent`.
- [ ] Run focused tests, then commit.

### Task 5: HTTP API

**Files:** create `src/server/customer-credit-routes.ts`; modify `src/server/http.ts`; create `tests/customer-credit-http.test.ts`.

- [ ] Red: HTTP tests prove authentication, CSRF, server-side denial for cashier on admin surfaces, owner/admin success paths, no client actor authority, safe error taxonomy, evaluation endpoint explicit exposure adapter, hold/policy/config routes.
- [ ] Green: implement thin routes and compose them.
- [ ] Run focused tests, then commit.

### Task 6: Duplicate warning and conservative manual merge primitive

**Files:** extend policy/service/routes; create/extend duplicate-merge tests.

- [ ] Red: tests cover deterministic exact phone/name normalization and warning ordering, non-blocking warning on create/edit, merge preview conflicts/impact, atomic idempotent commit/replay/conflict, canonical policy preservation, merged-away terminal state, no delete/auto-merge, concurrent double-merge conflict.
- [ ] Green: implement conservative primitive. Document clearly that receivable/sales/payment impact is reported as unavailable because those tables do not exist yet.
- [ ] Run focused tests, then commit.

### Task 7: Final verification and honest report

- [ ] Run `git diff --check`.
- [ ] Run `npm run verify` and capture exact pass/fail counts.
- [ ] Run `npm run build` only if client files changed.
- [ ] Run `git status`, `git diff --stat`, `git rev-parse HEAD`.
- [ ] Final report separates completed scope, deferred scope, and genuine open owner decisions; no production-ready claim if gaps remain.
