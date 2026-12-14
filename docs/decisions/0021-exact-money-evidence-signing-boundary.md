# 0021 — Exact-money evidence signing boundary

Status: implementation-boundary decision, 2026-12-14.
Authority: applies BR-G18 from `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` (asymmetric signing keypair separate from recovery keys) to exact-money operator evidence. This does not activate production by itself.

## Decision

Production exact-money operator evidence must be cryptographically signed before migration:

1. `exact-money-operator-entrypoint.ts` requires `--evidence-signing-key-file`. The file is an owner-held Ed25519 signing key whose public key and fingerprint are registered as the unique active `backup_key_epochs` signing epoch. The private key is never written to the database, artifact, audit log, proof summary, or repository.
2. Before the audit anchor is inserted, the evidence CLI signs the complete anchor payload: slice, installation, schema, backup/restore drill, execution window, migration actor, owner approver, owner decision reference, database file instance, artifact hash manifest, and generator identity.
3. `exact-money-production-migration.ts` requires `--trusted-evidence-signing-key-fingerprint`. Operators must copy that fingerprint from the owner-controlled signing-key custody record or write-protected/offsite catalog, never from the artifact root or database being verified.
4. Migration rejects missing or malformed evidence signatures, wrong/untrusted fingerprints, inactive/missing key epochs, signature verification failure, recomputation mismatch in `audit_events.payload_hash`, missing audit immutability triggers, or trigger SQL that is not the exact unconditional aborting shape.
5. Library-level migration validators remain reusable semantic validators. The signature gate belongs to the packaged production evidence/migration CLI boundary.

## Boundary that remains exact

This closes trigger-drop consistent forgery for an attacker who can rewrite artifact files and database rows but does not control the owner-held signing private key or the operator's externally supplied trusted fingerprint. Rewriting the audit row and recomputing `payload_hash` no longer suffices because the Ed25519 signature covers the canonical anchor payload.

This is still not proof against an attacker who controls the signing private key, the owner-approved fingerprint source, the operator command invocation, or the machine deeply enough to perform undetected offline binary substitution of both the verified state and the external custody evidence. SQLite triggers and hashes remain tamper-evidence/coherence controls, not standalone anti-forgery roots. Clone handling also remains a custody/rollback decision: a byte-identical pre-consumption clone is a restore/rollback incident or legitimate restore, not a distinct installation.

## Operational consequence

The signing key fingerprint is a small external root of trust and must be recorded in the owner key-custody witness checklist. If the fingerprint cannot be read from owner-controlled custody evidence, migration must stop. Loss or compromise of the signing key follows `docs/runbooks/backup-key-custody.md` rotation/compromise procedure; evidence generated under a compromised epoch is not production authority.
