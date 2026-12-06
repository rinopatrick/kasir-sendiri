# Backup/Restore V1 implementation slice plan

Status: implementation plan for owner review, not production readiness.

## Approval boundary

This slice implements only conservative/fail-closed engineering primitives from `backup-restore-operational-readiness.md` and ADR 0013. Final G8, detailed final G13, final G16, and final G18 remain open owner decisions. The implementation must not claim those gates are approved.

## In scope

1. Schema v7 backup inventory metadata: installation identity, manifest hash, snapshot hash/bytes, schema/app versions, authenticity state, retention/investigation-hold fields.
2. Local-only snapshot creation through SQLite `VACUUM INTO` into a caller-supplied local directory. No plaintext export API, cloud dependency, remote restore, or bytes-leaving-device flow.
3. Backup metadata listing and snapshot verification evidence.
4. Non-production restore-file drill on a scratch copy only: hash, installation match, strict same schema/app compatibility, `integrity_check`, `foreign_key_check`, and semantic counts.
5. Permission and audit skeleton using exact backup capabilities. Default role seed leaves sensitive backup capabilities owner-only until the exact matrix is owner-approved.
6. Restore-incarnation and continuity-marker primitives that are fail-closed and never activate a replacement database.
7. Tests for positive, negative, tamper, mismatch, incompatibility, permission, audit, and fail-closed continuity behavior.

## Explicitly deferred / not implemented

- Production database replacement or activation.
- Remote restore, automatic replay, automatic multi-store merge, cloud dependency, manual database editing, plaintext export off-device.
- HMAC/signature/key custody, journal/synchronous durability posture, exact continuity release mode, artifact scope beyond SQLite, first trusted device recovery.
- Scheduler, retention rotation, USB/offsite copy orchestration, UI, startup quarantine mode.

## Conservative seams and owner blockers

- `authenticity_status` starts as `unverified`; production restore preparation remains blocked unless an explicit owner-written incident risk acceptance is supplied and audited. This is a seam for review, not a claim that final G18 is decided.
- Compatibility is strict same schema and same app version because no forward migration path has been tested.
- Installation mismatch always refuses operational restore/drill preparation; clone/provisioning is out of scope.
- Activation markers cannot be released by this slice because non-mutating/no-seed startup control does not exist.

## Implementation order

1. Schema and permission skeleton.
2. Snapshot creation/listing/verification.
3. Restore-file drill guards.
4. Restore incarnation/continuity primitives.
5. Full verify and final evidence report.
