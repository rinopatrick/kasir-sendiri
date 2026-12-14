# Disaster-recovery drill evidence

This directory is the committed, inline evidence location for the drill-evidence hardening lane. The lane is intentionally limited to `tests/drill/` and `scripts/drill/`; it does not modify backup, exact-money, or production implementation source, and it does not activate production behavior.

## Reproduce

From the repository root on Node 26:

```sh
npm ci
node --test tests/drill/drill-evidence.test.ts
```

To regenerate one artifact:

```sh
node scripts/drill/run-drills.ts --drill restore --work-dir <absolute-work-dir> --artifact tests/drill/evidence/current/restore.evidence.json
node scripts/drill/run-drills.ts --drill power-loss --work-dir <absolute-work-dir> --artifact tests/drill/evidence/current/power-loss.evidence.json
node scripts/drill/run-drills.ts --drill continuity --work-dir <absolute-work-dir> --artifact tests/drill/evidence/current/continuity.evidence.json
node scripts/drill/run-drills.ts --drill rollback --work-dir <absolute-work-dir> --artifact tests/drill/evidence/current/rollback.evidence.json
```

The work directory is disposable drill scratch space. It may contain rehearsal keys and destroyed/restored database copies; do not commit it. Only the JSON artifacts under `current/` are evidence.

## Current drill outcomes

- `restore.evidence.json` — **pass**. Creates a protected signed/encrypted backup with verified external attachment bytes, destroys the source working copy, restores into isolated scratch space, and compares database-wide row counts/checksums plus exact-money semantic table checksums, exact minor probes, and attachment byte hashes. The protected drill also proves authenticity, encryption, scratch isolation, integrity, attachment scanning, continuity-control substrate, negative tamper rejection, and the authenticated legacy forward-restore matrix: signed/encrypted v7, v11, v19, and v23 backup payloads are restored only to scratch, custody-verified, forward-migrated to schema v24, and validated for row counts, money conservation, inventory conservation, and audit-event fingerprints before exposure.
- `power-loss.evidence.json` — **pass**. Starts a real child process writing a burst of 24 fully committed five-row exact-integer batches, waits until batch 25 is partially written inside an open transaction, force-kills the process tree with `taskkill /T /F` on Windows (`SIGKILL` elsewhere), reacquires the process lock, and verifies WAL/FULL synchronous recovery, `integrity_check`, clean foreign keys, complete committed batches, invisible partial batch, and exact minor totals. The same artifact now also copies a prepared EM-10 dormant database, externally kills real file-backed retirement children after the legacy drop, during copy-back, before/after report insertion, before commit, and after commit, then reopens each database and proves every recovery is either fully pre-retirement or fully post-retirement with no mixed objects, control rows, report rows, exact-data loss, integrity errors, or foreign-key violations.
- `continuity.evidence.json` — **blocked_gap**. This is intentionally not a fake pass. The drill proves restore incarnation markers are created fail-closed, non-owner release is denied, owner release writes audited marker state, activation release is blocked as not implemented, and protected manifest v2 restore preparation is refused by the legacy path. Because production activation/application-level continuity enforcement does not exist in the frozen source, the evidence honestly records that marked counter-sales continuation and continuity-specific sensitive-admin blocking are **not proven**.
- `rollback.evidence.json` — **pass** as lane-local rehearsal evidence. It creates the exact-money pre-migration fixture, verifies a pre-migration snapshot, runs the copy-only EM-5 rehearsal migration, verifies a post-migration snapshot, destroys the migration work copy, restores the verified pre-migration snapshot as the rollback path, and compares semantic checksums and exact minor values. It records D8 posture: restore of a verified backup is the only rollback path; no reverse SQL downgrade is present or attempted.

## Manual owner hardware checklist

The UPS pull-plug test is physical-owner evidence and is **manual_required_not_simulated** inside `power-loss.evidence.json`. The automated child-process kill is credible for abrupt process death, but it is not evidence about a real UPS, mains power, battery degradation, firmware, or machine boot behavior. The owner checklist in the artifact must be completed on physical hardware before claiming that portion of production readiness.

## Interpretation rule

A `pass` here is drill evidence within the stated rehearsal seam, not production activation. A `blocked_gap` is a successful honest evidence artifact documenting a production-credibility blocker; it must not be read as continuity-mode readiness. EM-9 activation and EM-10 retirement consume hash-indexed drill evidence bundles executably: missing, stale, wrongly bound, tampered, failed, or `blocked_gap` continuity evidence fails closed before production mutation.
