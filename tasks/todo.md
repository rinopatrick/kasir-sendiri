# Posting Engine Tasks

## Task 1: Posting contract + schema v2 design
**Acceptance criteria:**
- [x] Public input/result types exist for sale, purchase, transfer, adjust, reversal
- [x] Schema v2 preserves immutable ledger and stores validation metadata
**Verification:** typecheck/test red proof
**Dependencies:** None
**Files:** `src/posting.ts`, `src/db/schema.ts`, `tests/posting.test.ts`

## Task 2: Red tests for business rules
**Acceptance criteria:**
- [x] Tests cover sale price floor, negative stock, no-cap discount floor, atomic transfer, reversal-not-delete
**Verification:** `npm test` fails before implementation
**Dependencies:** Task 1

## Task 3-5: Implement and verify
**Acceptance criteria:**
- [x] All posting operations insert valid immutable movements
- [x] Transfer is one atomic pair with shared ref
- [x] Reversal writes inverse rows and preserves original rows
**Verification:** `npm run verify` green

## Task 6: CI
**Acceptance criteria:** GitHub Actions runs `npm ci && npm run verify` on push/PR

## Task 7-8: Reviews
**Acceptance criteria:** adversarial findings fixed or explicitly rejected with reason; final review clean

## Gate result

- [x] Hands-on drill-down gate passed; record: `docs/gates/2026-11-30-posting-engine-hands-on.md`
