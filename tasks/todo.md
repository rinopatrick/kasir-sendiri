# Posting Engine Tasks

## Task 1: Posting contract + schema v2 design
**Acceptance criteria:**
- [ ] Public input/result types exist for sale, purchase, transfer, adjust, reversal
- [ ] Schema v2 preserves immutable ledger and stores validation metadata
**Verification:** typecheck/test red proof
**Dependencies:** None
**Files:** `src/posting.ts`, `src/db/schema.ts`, `tests/posting.test.ts`

## Task 2: Red tests for business rules
**Acceptance criteria:**
- [ ] Tests cover sale price floor, discount cap, negative stock, atomic transfer, reversal-not-delete
**Verification:** `npm test` fails before implementation
**Dependencies:** Task 1

## Task 3-5: Implement and verify
**Acceptance criteria:**
- [ ] All posting operations insert valid immutable movements
- [ ] Transfer is one atomic pair with shared ref
- [ ] Reversal writes inverse rows and preserves original rows
**Verification:** `npm run verify` green

## Task 6: CI
**Acceptance criteria:** GitHub Actions runs `npm ci && npm run verify` on push/PR

## Task 7-8: Reviews
**Acceptance criteria:** adversarial findings fixed or explicitly rejected with reason; final review clean
