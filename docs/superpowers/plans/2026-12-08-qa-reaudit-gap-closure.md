# QA Re-Audit Gap Closure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close HOLD findings F5, F7, R1, and R2 with real executable browser evidence, without changing business logic, exact-money implementation, backup implementation, or Git main.

**Architecture:** Add the smallest production anti-fraud browser/API surface over the existing scanner/read-model services; seed browser evidence through real product APIs where practical; repair the manual-hold browser journey to use the existing approval handoff; correct the smallest design-token contrast defect and prove it with the existing WCAG scanner. The worktree remains on `fix/qa-reaudit-gaps`; no push, merge, PR, or main mutation.

**Tech Stack:** TypeScript, node:test, React client screens, existing SQLite services/routes, Playwright browser-QA harness.

## Global Constraints

- TDD red-green for every implementation and bugfix; no horizontal bulk-test slicing.
- Serial implementation in the main lane; no write subagents.
- Minimal-invasive UI consistent with the existing design system.
- No business-logic changes beyond additive fraud read/manual-scan exposure and harness approval-flow correction.
- Do not touch exact-money or backup implementations.
- Do not push, merge, open PR, or alter main.
- `npm run verify` must pass and git status must be clean at handoff.

## Public test seams

- HTTP seam: authenticated `/api/fraud/health`, `/api/fraud/findings`, `/api/fraud/scans` responses; catches auth/permission/service wiring and scan execution, misses visual rendering.
- Static browser-support seam: `tests/browser-qa-support.test.ts`; catches matrix registration drift and anti-slop registration gaps, misses live rendering.
- Browser seam: unmodified `npm run test:browser`; catches actual approval/manual-hold flow, populated piutang rendering, fraud rendering, mobile/desktop captures, contrast scan, misses only issues outside QA fixture.
- Stylesheet seam: computed `.form-note` contrast checked by the existing browser scanner; catches real AA ratio, misses unrelated theme combinations.

---

### Task 1: Fraud HTTP seam

**Files:**
- Create: `tests/anti-fraud-http.test.ts`
- Modify: `src/fraud/policy.ts`
- Modify: `src/fraud/policy-service.ts`
- Modify: `src/fraud/read-models.ts`
- Create: `src/server/fraud-routes.ts`
- Modify: `src/identity/permission-registry.ts`
- Modify: `src/server/http.ts`

**Interfaces:**
- Produces `validatedFraudPolicyFromCanonicalJson(input: unknown): ValidatedFraudPolicy` in `src/fraud/policy.ts`.
- Produces `readActiveFraudPolicy(db): { policyVersionId: number; version: number; rulesHash: string; policy: ValidatedFraudPolicy } | null` in `src/fraud/policy-service.ts`.
- Produces `listFraudFindingsWithLatestReview(db, { actorContext, limit? }): FraudFindingReadModel[]` in `src/fraud/read-models.ts`.
- Consumes existing `runManualFraudScan(db, actor, input)` and `readFraudHealth(db, input)`.
- Produces routes:
  - `GET /api/fraud/health` permission `fraud.read`
  - `GET /api/fraud/findings` permission `fraud.read`
  - `POST /api/fraud/scans` permission `fraud.scan`
- Produces active permission `fraud.scan` (`remoteRestricted: true`).

- [x] **Step 1: Write failing HTTP test** — `tests/anti-fraud-http.test.ts` asserts 401 unauthenticated, initial `never_run` health, 409 `fraud_policy_inactive` scan without active policy, successful manual scan after activation, healthy health state, and a critical `af04.sensitive_change` finding with sources.
- [x] **Step 2: Run test to verify it fails** — `node --test tests/anti-fraud-http.test.ts`; expected 404 before implementation.
- [ ] **Step 3: Implement canonical-policy rehydration** — parse canonical stored money as minor units without multiplying by 100 again; validate schema/timezone/rules/location overrides; return the same `rulesHash` as original validation.
- [ ] **Step 4: Implement active-policy/read-model helpers** — query active policy row, compare recomputed hash, list latest findings with exact source/latestReview shape.
- [ ] **Step 5: Implement routes/permission registration** — permissioned read endpoints; manual scan endpoint returns 201 `{ scanRunId, coverage, findingsCreated, findingsUpdated }`; missing active policy throws `ApiError(409,'fraud_policy_inactive',...)`.
- [ ] **Step 6: Run test to verify green** — `node --test tests/anti-fraud-http.test.ts` PASS.

### Task 2: Fraud browser surface and matrix coverage

**Files:**
- Create: `src/client/fraud-api.ts`
- Create: `src/client/screens/FraudScreen.tsx`
- Modify: `src/client/auth.ts` (`CLIENT_MODULES` route/permission)
- Modify: `src/client/app.ts` or client entry/render mapping
- Modify: `tests/browser-qa/smoke-plan.ts`
- Modify: `tests/browser-qa/run.ts`
- Modify: `tests/browser-qa-support.test.ts`

**Interfaces:**
- Consumes fraud HTTP routes from Task 1.
- Produces hash surface `#/fraud`, nav label `Fraud`, permission `fraud.read`.
- Produces `fetchFraudHealth()`, `fetchFraudFindings()`, `runFraudScan(csrfToken)` client helpers.
- Fraud screen exposes Indonesian copy: health state, last scan, scan button `Jalankan scan manual`, empty state, and finding rows with rule id/severity/observed value/window/source count.
- Browser matrix spec name `fraud` executes desktop and mobile captures after scan evidence exists.

- [ ] **Step 1: Write failing support assertions** — expected routes/modules include `#/fraud`; matrix contains executable fraud surface in owner-first order and anti-slop coverage includes it.
- [ ] **Step 2: Run support test red** — `node --test tests/browser-qa-support.test.ts`; expected missing fraud assertions.
- [ ] **Step 3: Implement minimal FraudScreen using existing panels/table/button styles** — loading/error/empty states, semantic table, exact-money formatting for `money_minor`, count/percent/text rendering, scan mutation error handling.
- [ ] **Step 4: Register route/module/nav and smoke surface** — deterministic text assertions tied to generated finding evidence.
- [ ] **Step 5: Seed evidence through real APIs in harness before matrix** — activate fraud policy with service-level bootstrap fixture where HTTP policy administration is out of browser scope, create sensitive audit facts through real authenticated API operations, POST manual scan, then capture populated fraud screen.
- [ ] **Step 6: Run support and fraud tests green** — support test and `node --test tests/anti-fraud-http.test.ts` PASS.

### Task 3: R1 manual-hold approval browser chain

**Files:**
- Modify: `tests/browser-qa/run.ts` (`captureCustomerJourney` and fixture-user seeding)
- Possibly modify: `tests/browser-qa/smoke-plan.ts` click preparations only if customer copy/assertions need adjustment

**Interfaces:**
- Consumes existing client manual-hold approval handoff in `CustomerScreen`.
- Consumes approval API: `POST /api/approvals`, `POST /api/approvals/:id/decision`, resubmission with `{ approvalId, code }`.
- Produces browser-visible hold evidence anchors `HOLD manual aktif`, `Browser QA menahan kredit sementara`, `Diset oleh`, `Diset pada`, then unhold evidence `Tidak ada hold aktif`, `Hold dilepas`.

- [ ] **Step 1: Reproduce R1 red** — run unmodified harness or targeted capture and confirm failure waiting for direct `Manual hold customer tersimpan.` after server returns approval-required.
- [ ] **Step 2: Write failing regression support assertion** — static harness assertion requires customer journey to execute approval-decision/resubmission path rather than expecting direct save.
- [ ] **Step 3: Implement harness approval flow** — create/log in a separate approver actor with `approval.decide.customer.credit_hold.write`, use API decision/password reauthentication for the approval request created by the browser draft, fill Approval ID and one-time code in the existing draft, resubmit through the UI.
- [ ] **Step 4: Verify targeted customer journey reaches matrix** — no fatal timeout; hold/unhold captures exist.
- [ ] **Step 5: Keep four-eyes real** — approver is a distinct user, not self-approval.

### Task 4: F7 populated piutang nonzero-sen evidence

**Files:**
- Modify: `tests/browser-qa/run.ts`
- Modify: `tests/browser-qa/smoke-plan.ts`
- Modify: `tests/browser-qa-support.test.ts` if expected matrix names/text change

**Interfaces:**
- Consumes existing credit-sale/open-item APIs (`postExactSaleDocument`, `/api/piutang/open-items`) and reminder view.
- Produces populated piutang browser matrix state with outstanding minor-unit amount ending in nonzero sen (for example `...,12` or `...,50`) rendered through `rupiahAccountingMinor`.
- Produces desktop and mobile captures of the populated state, not only API/service proof.

- [ ] **Step 1: Write failing support assertion** — piutang matrix spec requires populated customer/invoice/outstanding text and both viewports.
- [ ] **Step 2: Implement fixture through the narrowest real write path available in harness** — create customer/document/open item with deterministic nonzero-sen outstanding minor units before matrix capture.
- [ ] **Step 3: Capture populated `#/piutang`** — visible invoice id/customer/bucket/due date/status and exact formatted outstanding amount.
- [ ] **Step 4: Verify artifact metadata/report** — capture list includes desktop/mobile piutang populated evidence.

### Task 5: R2 AA contrast minimal design-token correction

**Files:**
- Modify: `src/client/styles.css`
- Modify: `tests/browser-qa-support.test.ts` or scanner regression coverage if a static guard is appropriate

**Interfaces:**
- Consumes existing `.form-note` and existing light-scheme palette.
- Produces `.form-note` text/background combination at true ratio >= 4.5:1, verified without relying on scanner's two-decimal rounded display.

- [ ] **Step 1: Compute current true ratio red** — `#605a50` on `#d8d1c3` is 4.495941:1, below 4.5.
- [ ] **Step 2: Choose minimal design-system correction** — darken text token minimally or adjust note foreground only; no new visual system, no redesign.
- [ ] **Step 3: Verify exact computed ratio >= 4.5:1** and browser anti-slop scanner no longer reports customer-policy violations.
- [ ] **Step 4: Capture/report before-after ratios** in final evidence.

### Task 6: Full verification, review, commit, and ownership evidence

**Files:**
- Modify generated QA artifacts only through `npm run test:browser` execution
- Modify/Create final evidence report only if required by existing artifact/report conventions
- Commit all changed source/test/docs/harness files; generated artifacts committed only if repository convention tracks them

- [ ] **Step 1: Run targeted tests** — fraud HTTP, browser support, customer/receivable related tests.
- [ ] **Step 2: Run `npm run verify`** — typecheck + exact-money static guard + all node tests pass.
- [ ] **Step 3: Run unmodified `npm run test:browser`** — no patch/env mutation; reaches matrix; all fraud/piutang/customer captures execute; fatal event filter passes; anti-slop AA scan passes.
- [ ] **Step 4: Invoke `code-review-and-quality`** and inspect diff for business/exact-money/backup violations.
- [ ] **Step 5: Commit all files** with clean `git status`; report exact per-item evidence in Indonesian: F5, F7, R1, R2, verification commands, capture artifact paths, ratios, and remaining limits.

## Self-review

- Spec coverage: F5 Task 1+2; F7 Task 4; R1 Task 3; R2 Task 5; verification/commit/report Task 6.
- No placeholders intentionally remain; implementation details may narrow during TDD only when the existing seam proves a smaller exact path.
- Types/interfaces are consistent: fraud scan response shape is shared by client API and smoke evidence.
