# Implementation Plan: Parity Matrix Master

Source spec: `docs/specs/2026-11-29-kasir-sendiri-full-parity-design.md`; evidence: `docs/discovery/teardown-ketoko.md`, `docs/discovery/teardown-round2.md`, `docs/discovery/what-i-understand.md`.

## Overview

Compile a living inventory of every evidenced Ketoko feature into `docs/parity-matrix.md`. This module is inventory only: every row starts at lifecycle `evidence`; no feature is designed or specified here.

## Rules

- Evidence is the source of truth; no invented features.
- Reconcile exact counts: 66 reports, 76 menu/resource entries, 71 config keys.
- Hardware is feature-level, distilled from raw hardware evidence plus runtime/store evidence; raw-string count must be explained.
- Group rows by module for later prioritization.
- Incremental commits per completed section.

## Task List

- [ ] Task 1: Create matrix format, lifecycle legend, reconciliation rules.
- [ ] Task 2: Compile 76 menu/resource entries with exact evidence lines.
- [ ] Task 3: Compile 66 report entries with exact evidence lines.
- [ ] Task 4: Compile 71 config keys with exact evidence lines.
- [ ] Task 5: Distill evidenced hardware features and reconcile raw evidence count.
- [ ] Task 6: Validate counts automatically/manually, then request adversarial completeness review.

## Acceptance Criteria

- Every row has category, module, item name, evidence path+line, and lifecycle `evidence`.
- Counts reconcile exactly or discrepancies are explicitly explained.
- No row is marked `spec`, `built`, or `verified-in-store`.
