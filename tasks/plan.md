# Implementation Plan: Posting Engine

Source spec: `docs/specs/2026-11-29-kasir-sendiri-full-parity-design.md`; decisions: `docs/discovery/decisions.md` D1-D8.

## Overview

Build the first business-rule slice on top of the immutable movement ledger: posting sale, purchase, transfer, adjust, and reversal with validation that matches store practice. This slice stays service-level; no HTTP API/auth/UI yet.

## Architecture Decisions

- TypeScript service functions are the contract shared later by offline client and server (D6).
- Movements remain immutable; reversal creates inverse rows and never deletes (D2).
- Sale price validation uses cost evidence stored on purchase movements (`unit_cost`).
- Negative stock default is block; admin override is allowed and actor-audited (D8).
- Transfer follows Patrick's rule: immediate systemic movement out/in, atomically, with one shared `ref_id`.

## Task List

### Phase 1: Contract + schema
- [x] Task 1: Add posting types and schema v2 columns for cost/price/discount metadata.
- [x] Task 2: Add failing tests for validation and posting semantics.

### Checkpoint: Red proof
- [x] `npm test` fails for missing posting service/schema behavior.

### Phase 2: Implementation
- [x] Task 3: Implement schema migration v2.
- [x] Task 4: Implement posting service for sale/purchase/transfer/adjust/reversal.
- [x] Task 5: Verify stock drill-down and reversal behavior from test DB.

### Checkpoint: Green
- [x] `npm run verify` passes.

### Phase 3: Quality gates
- [x] Task 6: Add GitHub Actions CI running `npm run verify` on every push/PR.
- [x] Task 7: Run adversarial fresh-context review, fix valid findings.
- [x] Task 8: Run final code-quality review and prepare merge.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Negative-stock policy not yet explicitly decided | Wrong blocking behavior in store | Conservative default + explicit policy object + ownership gate |
| Cost model too simple for full accounting | Laba inaccurate later | Store immutable unit_cost on purchase movements now; refine weighted-average/FIFO later |
| Roles/auth not built yet | Cannot fully enforce admin identity | Actor contract is explicit service input; real auth comes in security phase |

## Open Questions for Patrick Gate

D8 resolved the original open questions: moving average is official; negative stock blocks by default with audited admin override; no percentage discount cap; raw fractional values retained. Hands-on gate result is recorded in `docs/gates/2026-11-30-posting-engine-hands-on.md`.
