# Backup/Restore Substrate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `executing-plans` only after Patrick/owner explicitly authorizes implementation and the orchestrator confirms the runtime/schema lock. This document is an executable implementation plan, not permission to implement, not production activation, and not a production-readiness claim. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** build the fail-closed backup/restore substrate — durability, protected snapshot packages, authenticity anchors, scheduler/copy evidence, restore drills, capability enforcement, continuity/security primitives, and attachment-artifact extensibility — without enabling production restore or operational activation.

**Architecture:** keep the existing SQLite/local-first system of record, add one additive lane-local schema foundation, and implement small focused modules under `src/backup/`. Plaintext SQLite working copies may exist only in owner-protected local storage; every portable/rotated copy is an encrypted, signed, catalog-anchored package. Production replacement/activation, cloud/offsite transport, arbitrary export, remote restore, automatic replay, database merge, and attachment byte backup remain outside this plan.

**Tech stack:** Node.js TypeScript, `node:sqlite`, Node standard-library `node:crypto`/`node:fs`/`node:child_process`, existing canonical JSON and local-path helpers, `node:test`. No new runtime dependency.

## 1. Authority, sources, and precedence

| Source | Use in this plan |
|---|---|
| `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` | Final owner decision record. All 13 answers are adopted and binding. |
| `docs/decisions/0018-backup-restore-gate-consolidation-brief.md` | Exact conservative recommendation text incorporated by ADR 0019, especially BR-G1/G2/G4/G5/G6/G8/G16/G18 and BR-G13A. |
| `docs/design/backup-restore-operational-readiness.md` | Main technical threat model, artifact matrix, runbook invariants, and implementation gaps. |
| `docs/design/backup-restore-v1-owner-blockers.md` | Existing implemented conservative posture and fail-closed seams. |
| `docs/design/backup-restore-v1-implementation-plan.md` | Existing V1 local-only slice boundary. |
| `docs/decisions/0013-backup-restore-owner-decisions.md` | Historical floor and owner-approved constraints; residual open gates are superseded by ADR 0019 only where ADR 0019 says so. |
| `src/backup/service.ts`, `src/backup/cli.ts`, `src/server/http.ts`, `src/server/router.ts`, `src/db/schema.ts`, `src/identity/permission-registry.ts` | Current implementation surfaces to extend, not replace wholesale. |

Precedence rule: ADR 0019 is final for owner policy; the readiness document is final for technical threat interpretation unless it conflicts with ADR 0019; current code is the implementation baseline. Do not reopen exact-money D1–D8, do not reopen attachment object/retention lane decisions, and do not treat this substrate as evidence activation.

## 2. Global constraints binding every task

1. **No production activation.** Do not implement database replacement, activation as system of record, startup normal-traffic restore mode, automatic replay, automatic database merge, remote restore, cloud dependency, or manual database editing.
2. **Fail closed by default.** Missing keys, missing catalog, unapproved destination, authenticity failure, artifact coverage uncertainty, unsupported attachment provider, continuity ambiguity, or operational-mode ambiguity must block the affected operation and write denial/error evidence. Never silently degrade.
3. **Plaintext boundary.** Plaintext snapshots are internal working artifacts only. No plaintext `.sqlite` may be copied to USB/offsite/catalog/export. Portable payloads are encrypted packages. `backup.export` remains `reserved-future` and no arbitrary export API is implemented.
4. **Key custody boundary.** The database, backup folder, audit payload, logs, CLI arguments, environment dumps, and manifests must never contain plaintext DEK, owner recovery private key, signing private key, provider token, device secret, session token, enrollment code, or overlay secret. Public keys/fingerprints and wrapped-key hashes are allowed.
5. **Durability floor.** WAL + `synchronous=FULL`, explicit checkpoint policy, busy retry, single-instance process lock, shutdown/handle-closure contract, sidecar lifecycle, and real child-process/power-loss rehearsal are mandatory. `synchronous=NORMAL` or weaker is forbidden unless a future owner-written risk acceptance exists; none exists in this plan.
6. **Authenticity floor.** Production restore selection is blocked unless Ed25519 signature verification and catalog anchor verification pass. Tampered manifest/hash/payload negative cases must fail. A prior authenticity failure cannot be overridden by code; only the existing owner-written incident-specific risk-acceptance path may record the owner decision.
7. **RPO/media floor.** Scheduler interval defaults to 60 minutes and may be lowered only to a tested value no lower than 15 minutes. Automated second-media lag follows the snapshot interval or 60 minutes maximum when infrastructure exists. USB/offline/offsite copy target is close-of-business/24h plus explicit grace. Internal-only is not production disaster recovery.
8. **Continuity floor.** Every restore incarnation is continuity-required. Sensitive admin operations are blocked while continuity is active. Counter sales require smoke-test evidence and continuity correlation. Suspicious restore/full-freeze blocks all input. Release is owner/owner-approved and audited. Activation release remains unimplemented/fail-closed in this substrate.
9. **Security-state floor.** Force re-login, invalidate/reissue ambiguous enrollment/approval state, preserve throttle/lockout evidence before any reapply decision, review device trust, and rotate credentials when comparator evidence is absent or compromise is possible.
10. **Artifact honesty.** Manifest format v2 must state exact artifact coverage. `database_only_no_external_bytes_claimed` or `database_plus_interface_manifest_only` is not attachment backup coverage and cannot satisfy production evidence activation. Attachment byte copy/restore is explicitly deferred to the later attachment backup task.
11. **Migration governance.** Current baseline is schema v18. The lane-local migration label is **v19-backup-substrate-local**, non-final. Orchestrator locks/renumbers final migration numbering against `main` at integration. Do not edit already-integrated migrations.
12. **Serial implementation doctrine.** Runtime/schema writes are serial. Read-only review, fixture design, threat analysis, and test design may be parallel. If implementation subagents are authorized, exactly one writing implementation subagent works at a time and the main lane integrates/verifies between tasks.
13. **TDD without exception.** Write focused failing tests first, watch them fail for the right reason, implement minimally, watch them pass, then run `npm run verify` before each commit unless a narrower check is explicitly listed as sufficient for an intermediate red/green step.
14. **Local artifact paths.** Reuse `src/lib/local-paths.ts`; NUL, traversal, symlink/junction escape, UNC/network URL, and non-canonical paths are refused. Windows drive paths are local; UNC paths are not.
15. **No operator secret arguments.** CLI secrets come only from environment variables or interactive hidden input implemented later by the operational lane. This plan does not add secret command arguments.
16. **Signing-key custody boundary.** This substrate standardizes the separate Ed25519 keypair, public key epochs, rotation, and signer interface. It does not invent unattended OS-protected signing-private-key storage or activation-time key unlock. Scheduler/copy code receives an already constructed signer in memory and fails closed when it is absent; production unattended signing-key custody is an explicit later operational activation dependency, not a silent plaintext file default.

## 3. Dependency graph and allowed parallelism

```text
T1 substrate schema foundation v19-backup-substrate-local
  │
  ▼
T2 durability/process-lock/shutdown contract
  │
  ▼
T3 capability matrix + service actors + permission names
  │
  ▼
T4 envelope encryption + owner recovery public-key registration
  │
  ▼
T5 protected manifest v2 + Ed25519 signing + catalog authenticity anchor
  │
  ▼
T6 artifact-scope extensibility interface for attachment bytes
  │
  ▼
T7 scheduler tick + RPO staleness monitoring
  │
  ▼
T8 approved-media copy orchestration + rotation/custody evidence
  │
  ▼
T9 protected restore drill harness
  │
  ▼
T10 security-state reconciliation + continuity-mode enforcement
  │
  ▼
T11 integration hardening, evidence matrix, final verification
```

Execution is serial in exactly this order because later tasks consume the exact interfaces and schema of earlier tasks. The following may run in parallel only as read-only/non-runtime work: adversarial review of crypto format, test-fixture design, child-process rehearsal design review, UI/status copy design, and migration-shape review. No parallel writes are allowed to `src/db/schema.ts`, permission registry, server router, backup service, or migrations.

### Gate-stop rule for every task

Stop before implementation and after the green test run whenever any of these occurs: runtime/packaging cannot satisfy the test, a negative test cannot be made deterministic, a secret boundary cannot be enforced, final migration numbering is requested before orchestrator lock, or a requested change would activate production operation. Record the blocker and do not weaken the contract.

## 4. Lane-local migration numbering — provisional v19

> **WARNING — lane-local/non-final:** v19 is valid only inside a backup-substrate implementation branch. Orchestrator must renumber against `main` at integration. If another runtime/schema lane lands first, rename the export/import/user_version/tests without changing semantics. Semantics are authoritative, not the number.

Baseline: `SCHEMA_VERSION = 18`. Planned lane-local target: `SCHEMA_VERSION = 19`, implemented as `src/db/backup-substrate-migration.ts` exporting `BACKUP_SUBSTRATE_MIGRATION_BR01` and `applyBackupSubstrateMigration(db)`.

The migration is additive and transactional through the existing migration runner. Do not rebuild `backup_copies`: its `copy_kind` CHECK only allows `local_working`, and that legacy meaning remains correct. New protected/rotated copies live in `backup_copy_packages`.

Exact schema contract:

```sql
CREATE TABLE backup_key_epochs (
  id TEXT PRIMARY KEY,
  key_kind TEXT NOT NULL CHECK (key_kind IN ('recovery','signing')),
  public_key_pem TEXT NOT NULL,
  public_key_fingerprint TEXT NOT NULL UNIQUE CHECK (length(public_key_fingerprint) = 64),
  status TEXT NOT NULL CHECK (status IN ('active','retired','compromised')),
  owner_decision_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT,
  retired_at TEXT,
  compromise_reason TEXT
);
CREATE UNIQUE INDEX backup_key_epochs_one_active_kind_idx
  ON backup_key_epochs(key_kind) WHERE status = 'active';

CREATE TABLE backup_key_custody_attestations (
  id TEXT PRIMARY KEY,
  key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  copy_label TEXT NOT NULL,
  storage_class TEXT NOT NULL CHECK (storage_class IN ('offline_usb','paper_backup','hardware_token','owner_controlled_other')),
  custodian_label TEXT NOT NULL,
  separation_assertion TEXT NOT NULL CHECK (length(separation_assertion) >= 20),
  attested_at TEXT NOT NULL,
  attested_by_user_id TEXT NOT NULL,
  UNIQUE (key_epoch_id, copy_label)
);
CREATE TRIGGER backup_key_custody_attestations_no_update BEFORE UPDATE ON backup_key_custody_attestations BEGIN
  SELECT RAISE(ABORT, 'backup key custody attestations immutable: append a correction attestation instead');
END;
CREATE TRIGGER backup_key_custody_attestations_no_delete BEFORE DELETE ON backup_key_custody_attestations BEGIN
  SELECT RAISE(ABORT, 'backup key custody attestations immutable: append a correction attestation instead');
END;

CREATE TABLE backup_payload_protection (
  backup_id TEXT PRIMARY KEY REFERENCES backup_inventory(id),
  payload_format_version INTEGER NOT NULL CHECK (payload_format_version = 1),
  payload_path TEXT NOT NULL UNIQUE,
  payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256) = 64),
  payload_bytes INTEGER NOT NULL CHECK (payload_bytes >= 0),
  plaintext_sha256 TEXT NOT NULL CHECK (length(plaintext_sha256) = 64),
  plaintext_bytes INTEGER NOT NULL CHECK (plaintext_bytes >= 0),
  encryption_algorithm TEXT NOT NULL CHECK (encryption_algorithm = 'RSA_OAEP_SHA256+AES_256_GCM'),
  recovery_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  wrapped_dek_sha256 TEXT NOT NULL CHECK (length(wrapped_dek_sha256) = 64),
  signature_algorithm TEXT NOT NULL CHECK (signature_algorithm = 'Ed25519'),
  signature TEXT NOT NULL,
  signing_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  signed_manifest_sha256 TEXT NOT NULL CHECK (length(signed_manifest_sha256) = 64),
  artifact_coverage TEXT NOT NULL CHECK (artifact_coverage IN (
    'database_only_no_external_bytes_claimed',
    'database_plus_interface_manifest_only',
    'database_plus_external_bytes'
  )),
  created_at TEXT NOT NULL,
  created_by_actor_id TEXT NOT NULL
);

CREATE TABLE backup_protected_verifications (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  verified_at TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  verification_kind TEXT NOT NULL CHECK (verification_kind IN (
    'protected_package','catalog_anchor','copy_package','restore_file_drill','tamper_negative'
  )),
  result TEXT NOT NULL CHECK (result IN ('pass','fail','blocked')),
  payload_hash_match INTEGER CHECK (payload_hash_match IS NULL OR payload_hash_match IN (0,1)),
  manifest_hash_match INTEGER CHECK (manifest_hash_match IS NULL OR manifest_hash_match IN (0,1)),
  signature_valid INTEGER CHECK (signature_valid IS NULL OR signature_valid IN (0,1)),
  catalog_anchor_valid INTEGER CHECK (catalog_anchor_valid IS NULL OR catalog_anchor_valid IN (0,1)),
  artifact_scan_result TEXT CHECK (artifact_scan_result IS NULL OR artifact_scan_result IN ('pass','skipped_interface_only','fail')),
  reason TEXT,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json))
);
CREATE INDEX backup_protected_verifications_backup_idx ON backup_protected_verifications(backup_id, verified_at);
CREATE TRIGGER backup_protected_verifications_no_update BEFORE UPDATE ON backup_protected_verifications BEGIN
  SELECT RAISE(ABORT, 'backup protected verification immutable: append a new verification instead');
END;
CREATE TRIGGER backup_protected_verifications_no_delete BEFORE DELETE ON backup_protected_verifications BEGIN
  SELECT RAISE(ABORT, 'backup protected verification immutable: append a new verification instead');
END;

CREATE TABLE backup_catalog_configs (
  id TEXT PRIMARY KEY,
  catalog_path TEXT NOT NULL UNIQUE,
  owner_controlled INTEGER NOT NULL CHECK (owner_controlled IN (0,1)),
  write_protected INTEGER NOT NULL CHECK (write_protected IN (0,1)),
  offsite_or_separated INTEGER NOT NULL CHECK (offsite_or_separated IN (0,1)),
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK (owner_approved IN (0,1)),
  owner_decision_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  retired_at TEXT
);

CREATE TABLE backup_catalog_anchors (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  anchor_kind TEXT NOT NULL CHECK (anchor_kind IN ('manifest','verification')),
  anchor_payload_sha256 TEXT NOT NULL CHECK (length(anchor_payload_sha256) = 64),
  signature TEXT NOT NULL,
  signing_key_fingerprint TEXT NOT NULL CHECK (length(signing_key_fingerprint) = 64),
  catalog_path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('written','verified','failed','refused')),
  error TEXT,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  actor_id TEXT NOT NULL
);
CREATE INDEX backup_catalog_anchors_backup_idx ON backup_catalog_anchors(backup_id, anchor_kind, created_at);

CREATE TABLE backup_copy_destinations (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('usb_rotation_a','usb_rotation_b','offline_write_protected','offsite_encrypted','catalog')),
  root_path TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK (owner_approved IN (0,1)),
  approved_by_user_id TEXT,
  approved_at TEXT,
  media_rotation_group TEXT,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  retired_at TEXT,
  retired_by_user_id TEXT
);

CREATE TABLE backup_copy_packages (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  destination_id TEXT NOT NULL REFERENCES backup_copy_destinations(id),
  copy_role TEXT NOT NULL CHECK (copy_role IN ('usb_rotation','offline_write_protected','offsite_encrypted','catalog_anchor')),
  package_path TEXT NOT NULL UNIQUE,
  manifest_path TEXT NOT NULL,
  signature_path TEXT NOT NULL,
  package_sha256 TEXT NOT NULL CHECK (length(package_sha256) = 64),
  package_bytes INTEGER NOT NULL CHECK (package_bytes >= 0),
  manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) = 64),
  status TEXT NOT NULL CHECK (status IN ('created','verified','failed','quarantined','retirement_pending','retired')),
  encryption_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  signing_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  created_at TEXT NOT NULL,
  created_by_actor_id TEXT NOT NULL,
  verified_at TEXT
);
CREATE INDEX backup_copy_packages_backup_idx ON backup_copy_packages(backup_id, created_at);
CREATE INDEX backup_copy_packages_destination_idx ON backup_copy_packages(destination_id, created_at);

CREATE TABLE backup_custody_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'package_created','catalog_anchor_written','copy_started','copy_verified','copy_failed',
    'media_rotated_in','media_rotated_out','write_protect_asserted','retention_hold_applied',
    'retention_hold_released','retirement_recommended','retirement_executed','catalog_anchor_verified'
  )),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','service','system')),
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  previous_event_hash TEXT CHECK (previous_event_hash IS NULL OR length(previous_event_hash) = 64),
  event_hash TEXT NOT NULL UNIQUE CHECK (length(event_hash) = 64),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json))
);
CREATE TRIGGER backup_custody_events_no_update BEFORE UPDATE ON backup_custody_events BEGIN
  SELECT RAISE(ABORT, 'backup custody events immutable: append a correction event instead');
END;
CREATE TRIGGER backup_custody_events_no_delete BEFORE DELETE ON backup_custody_events BEGIN
  SELECT RAISE(ABORT, 'backup custody events immutable: append a correction event instead');
END;

CREATE TABLE backup_scheduler_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  snapshot_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (snapshot_interval_minutes BETWEEN 15 AND 1440),
  second_media_lag_minutes INTEGER NOT NULL DEFAULT 60 CHECK (second_media_lag_minutes BETWEEN 15 AND 1440),
  offline_offsite_grace_minutes INTEGER NOT NULL DEFAULT 60 CHECK (offline_offsite_grace_minutes BETWEEN 0 AND 720),
  daily_copy_target_hour_local INTEGER NOT NULL DEFAULT 21 CHECK (daily_copy_target_hour_local BETWEEN 0 AND 23),
  updated_at TEXT NOT NULL,
  updated_by_actor_id TEXT
);
INSERT INTO backup_scheduler_state(id, enabled, updated_at)
VALUES (1, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'));

CREATE TABLE backup_scheduler_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('manual_cli','scheduled_tick','startup_catchup')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed','skipped_disabled','skipped_not_due','failed_closed')),
  actor_service_id TEXT NOT NULL,
  backup_id TEXT REFERENCES backup_inventory(id),
  error TEXT
);

CREATE TABLE backup_staleness_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tier TEXT NOT NULL CHECK (tier IN ('local_snapshot','second_media','offline_or_offsite')),
  event_type TEXT NOT NULL CHECK (event_type IN ('missed','recovered')),
  due_at TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  backup_id TEXT REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  reason TEXT NOT NULL,
  details_json TEXT NOT NULL CHECK (json_valid(details_json))
);
CREATE TRIGGER backup_staleness_events_no_update BEFORE UPDATE ON backup_staleness_events BEGIN
  SELECT RAISE(ABORT, 'backup staleness events immutable');
END;
CREATE TRIGGER backup_staleness_events_no_delete BEFORE DELETE ON backup_staleness_events BEGIN
  SELECT RAISE(ABORT, 'backup staleness events immutable');
END;

CREATE TABLE backup_restore_drill_runs (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  operator_user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pass','fail','blocked')),
  authenticity_result TEXT NOT NULL CHECK (authenticity_result IN ('pass','fail','blocked')),
  integrity_ok INTEGER CHECK (integrity_ok IS NULL OR integrity_ok IN (0,1)),
  foreign_key_ok INTEGER CHECK (foreign_key_ok IS NULL OR foreign_key_ok IN (0,1)),
  artifact_scan_result TEXT NOT NULL CHECK (artifact_scan_result IN ('pass','skipped_interface_only','fail')),
  negative_tamper_result TEXT NOT NULL CHECK (negative_tamper_result IN ('pass','fail','not_run')),
  continuity_enforcement_result TEXT NOT NULL CHECK (continuity_enforcement_result IN ('pass','fail','not_run')),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  semantic_counts_json TEXT NOT NULL CHECK (json_valid(semantic_counts_json)),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  error TEXT
);

CREATE TABLE restore_security_evidence (
  id TEXT PRIMARY KEY,
  incarnation_id TEXT NOT NULL REFERENCES restore_incarnations(id),
  evidence_kind TEXT NOT NULL CHECK (evidence_kind IN (
    'session_revocation','enrollment_invalidation','approval_invalidation','throttle_snapshot',
    'throttle_reapply_decision','device_trust_review','credential_rotation_decision','operator_smoke_test'
  )),
  status TEXT NOT NULL CHECK (status IN ('pending','completed','blocked','not_applicable')),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  completed_at TEXT,
  completed_by_user_id TEXT,
  UNIQUE (incarnation_id, evidence_kind)
);

CREATE TABLE restore_continuity_states (
  incarnation_id TEXT PRIMARY KEY REFERENCES restore_incarnations(id),
  mode TEXT NOT NULL CHECK (mode IN ('fail_closed','counter_sales_with_marker','full_freeze')),
  incident_id TEXT,
  smoke_test_completed INTEGER NOT NULL DEFAULT 0 CHECK (smoke_test_completed IN (0,1)),
  full_freeze_reason TEXT,
  updated_at TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL
);

CREATE TABLE first_trusted_device_ceremonies (
  id TEXT PRIMARY KEY,
  incarnation_id TEXT NOT NULL REFERENCES restore_incarnations(id),
  device_enrollment_id TEXT NOT NULL UNIQUE REFERENCES auth_device_enrollments(id),
  owner_user_id TEXT NOT NULL,
  witness_label TEXT NOT NULL,
  local_console_assertion TEXT NOT NULL CHECK (length(local_console_assertion) >= 20),
  operator_attended INTEGER NOT NULL CHECK (operator_attended = 1),
  other_device_review_required INTEGER NOT NULL DEFAULT 1 CHECK (other_device_review_required = 1),
  status TEXT NOT NULL CHECK (status IN ('created','consumed','cancelled')),
  created_at TEXT NOT NULL,
  consumed_device_id TEXT REFERENCES auth_devices(id)
);
```

Orchestrator renumber instructions: read latest migration on `main`; choose the next free number; rename `BACKUP_SUBSTRATE_MIGRATION_BR01` export references accordingly; update `src/db/schema.ts`, migration tests, and exact `user_version` assertions. Never edit v1–v18 integrated migrations.

## 5. File structure map

Create:

- `src/db/backup-substrate-migration.ts` — lane-local additive schema migration.
- `src/db/durability.ts` — durable open/configure/checkpoint/process-lock/shutdown contract.
- `src/backup/service-actor.ts` — typed service principal constructors/validators.
- `src/backup/capability-matrix.ts` — owner-adopted capability matrix and backup-specific authorization guard.
- `src/backup/key-management.ts` — public-key epoch registration/retirement metadata.
- `src/backup/crypto-envelope.ts` — RSA-OAEP-wrapped random DEK + AES-256-GCM package codec.
- `src/backup/manifest.ts` — manifest v2 builder/parser/validator.
- `src/backup/signing.ts` — Ed25519 signing/verification interfaces.
- `src/backup/catalog.ts` — append-only signed catalog writer/reader/verifier.
- `src/backup/protected-service.ts` — protected backup creation and authenticity verification orchestration.
- `src/backup/artifact-provider.ts` — artifact provider types and manifest/index hashing.
- `src/backup/attachment-artifact-provider.ts` — interface-only attachment manifest adapter; no byte copy.
- `src/backup/scheduler.ts` — one-shot scheduler tick and configuration service.
- `src/backup/staleness.ts` — tiered staleness evaluation/recording.
- `src/backup/copy-orchestration.ts` — destination registration, encrypted package replication, verification.
- `src/backup/rotation.ts` — custody-aware retention planning and explicit execution.
- `src/backup/custody.ts` — hash-chained custody event writer/verifier.
- `src/backup/restore-drill.ts` — protected restore drill harness.
- `src/backup/security-posture.ts` — BR-G6 reconciliation primitives.
- `src/backup/first-trusted-device.ts` — BR-G13B owner-attended first trusted device ceremony guard.
- `src/backup/continuity-mode.ts` — BR-G8 state/read model and route policy.
- `tests/helpers/backup-durability-child.ts` — real child-process helper.
- Focused tests listed per task.

Modify:

- `src/db/schema.ts` — import/register lane-local migration and bump lane-local `SCHEMA_VERSION`.
- `src/server/index.ts`, `src/backup/cli.ts`, `src/receivable-reminders/cli.ts` — use durable production open/close contract for file-backed DBs.
- `src/identity/permission-registry.ts` — add `backup.retention_hold`, exact internal surfaces, service-process declarations.
- `src/backup/service.ts` — delegate backup authorization to the matrix; tighten continuity release preconditions; reuse manifest v2 types where compatible.
- `src/server/router.ts` — enforce continuity route policy after authentication/CSRF and before handler execution.
- `src/server/http.ts` — expose only fail-closed status/metadata endpoints required by the substrate; no export/activation endpoint.
- `src/backup/cli.ts` — add one-shot operator commands for scheduler tick, protected verify, copy verify, drill, and status; no daemon installation.
- Existing backup/permission tests only where behavior intentionally changes.

---

### Task 1: Lane-local substrate schema foundation

**Files:**
- Create: `src/db/backup-substrate-migration.ts`
- Modify: `src/db/schema.ts`
- Test: `tests/backup-substrate-schema.test.ts`

**Interfaces:**
- Produces: `applyBackupSubstrateMigration(db: DatabaseSync): void`; tables in §4.
- Consumed by: all later tasks.

- [ ] **Step 1: Write the failing schema test**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';

test('lane-local backup substrate migration creates protected copy scheduler custody and drill tables', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.equal(SCHEMA_VERSION, 19);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 19);
  for (const table of [
    'backup_key_epochs','backup_payload_protection','backup_catalog_anchors','backup_copy_destinations',
    'backup_copy_packages','backup_custody_events','backup_scheduler_state','backup_scheduler_runs',
    'backup_staleness_events','backup_restore_drill_runs','restore_security_evidence','restore_continuity_states',
    'backup_key_custody_attestations','backup_catalog_configs','first_trusted_device_ceremonies','backup_protected_verifications',
  ]) {
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
  }
  assert.equal((db.prepare('SELECT enabled FROM backup_scheduler_state WHERE id=1').get() as { enabled: number }).enabled, 0);
});
```

- [ ] **Step 2: Run focused test and watch it fail**

Run: `node --test tests/backup-substrate-schema.test.ts`
Expected: FAIL because `SCHEMA_VERSION` is 18 and substrate tables do not exist.

- [ ] **Step 3: Implement migration and register it**

Implement exactly the DDL in §4 in `src/db/backup-substrate-migration.ts`; export:

```ts
import type { DatabaseSync } from 'node:sqlite';
export const BACKUP_SUBSTRATE_MIGRATION_BR01 = `...exact DDL from section 4...`;
export function applyBackupSubstrateMigration(db: DatabaseSync): void {
  db.exec(BACKUP_SUBSTRATE_MIGRATION_BR01);
}
```

In `src/db/schema.ts`, import it, change lane-local `SCHEMA_VERSION` to `19`, and after the v18 branch call `applyBackupSubstrateMigration(db)` under the version-19 conditional. Keep the existing outer migration transaction/foreign-key checks unchanged.

- [ ] **Step 4: Add negative schema tests**

Test all of these exactly:
1. only one active key epoch per `key_kind` is allowed;
2. custody and staleness UPDATE/DELETE raise immutability errors;
3. invalid `artifact_coverage`, invalid destination kind, and invalid scheduler interval below 15 fail CHECK constraints;
4. migration failure leaves `PRAGMA user_version` unchanged and no partial substrate tables in a fresh file-backed database;
5. `backup_copy_destinations` insertion default is `active=0` and `owner_approved=0` (fail-closed).

- [ ] **Step 5: Run green verification**

Run: `node --test tests/backup-substrate-schema.test.ts`
Expected: PASS.
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/db/backup-substrate-migration.ts src/db/schema.ts tests/backup-substrate-schema.test.ts
git commit -m "feat: add backup substrate schema foundation"
```

**Gate-stop:** stop for orchestrator/owner schema review before runtime behavior if the final table shape changed during implementation. Never treat v19 as final numbering.

**Definition of done:** schema is additive, transactional, fail-closed by default, lane-local numbering warning is preserved, immutability/CHECK negative tests pass, and no production runtime behavior exists yet.

---

### Task 2: Durability, process-lock, busy retry, shutdown contract

**Files:**
- Create: `src/db/durability.ts`, `tests/helpers/backup-durability-child.ts`, `tests/backup-durability.test.ts`
- Modify: `src/server/index.ts`, `src/backup/cli.ts`, `src/receivable-reminders/cli.ts`, `src/db/schema.ts`, `src/backup/service.ts`

**Interfaces:**
- Produces:

```ts
export interface DurableDatabaseHandle {
  db: DatabaseSync;
  dbPath: string;
  close(): void;
}
export function configureDurableSqlite(db: DatabaseSync): { journalMode: string; synchronous: number };
export function checkpointWal(db: DatabaseSync, mode?: 'PASSIVE' | 'FULL' | 'RESTART' | 'TRUNCATE'): void;
export function acquireDatabaseProcessLock(dbPath: string, options?: { timeoutMs?: number }): { close(): void };
export function openDurableKasirDatabase(dbPath: string, options?: { lockTimeoutMs?: number }): DurableDatabaseHandle;
export function isSqliteBusyError(error: unknown): boolean;
export function withSqliteBusyRetry<T>(work: () => T, options?: { timeoutMs?: number; initialDelayMs?: number; maxDelayMs?: number }): T;
```

- Consumed by: server/CLI startup and later snapshot/copy/scheduler tasks.

Contract details:
- `configureDurableSqlite` executes `PRAGMA journal_mode=WAL`, `PRAGMA synchronous=FULL`, `PRAGMA busy_timeout=5000`, `PRAGMA foreign_keys=ON` for file-backed databases and returns actual values read back. It throws `durable_pragma_failed` if WAL/FULL is not actually applied.
- `openDurableKasirDatabase` rejects `:memory:` because the production lock contract is file-scoped; tests for in-memory schemas continue to use raw `DatabaseSync` and do not claim durability.
- Process lock uses a separate SQLite lock database at `<dbPath>.process-lock.sqlite`. The holder opens it, sets `busy_timeout=50`, creates `process_lock(id INTEGER PRIMARY KEY CHECK(id=1), holder TEXT NOT NULL)` if absent, executes `BEGIN IMMEDIATE`, inserts/replaces id 1 with a random holder token, and keeps the transaction and handle open until `close()`. A competing process attempts the same transaction and receives busy timeout. A crashed process releases the OS/SQLite lock; no stale pid file heuristic is used.
- `close()` rolls back the lock transaction if still active, closes lock DB, checkpoints main WAL with `TRUNCATE` on clean shutdown, closes main DB exactly once, and is idempotent. Shutdown ordering is lock held until main DB close finishes.
- `isSqliteBusyError` recognizes Node SQLite busy/locked errors by stable error text/code available in the pinned runtime; use it only for retry classification, never to swallow errors silently.
- `withSqliteBusyRetry` is synchronous and bounded: default `timeoutMs=5000`, `initialDelayMs=25`, exponential backoff capped at `maxDelayMs=250`, jittered by a deterministic-in-test monotonic clock injection point if needed. It retries only `isSqliteBusyError` failures. Because callers pass the whole transactional unit as `work`, retrying never creates commit ambiguity; when timeout expires it rethrows the last busy error unchanged. It does not catch constraint, corruption, or logic errors.

- [ ] **Step 1: Write failing pragma/unit tests**

```ts
test('durable sqlite file database enforces WAL FULL busy timeout and checkpoint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-durable-'));
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  try {
    const pragmas = configureDurableSqlite(opened.db);
    assert.equal(pragmas.journalMode.toLowerCase(), 'wal');
    assert.equal(pragmas.synchronous, 2); // SQLite FULL is numeric 2; verify by PRAGMA readback too.
    assert.equal((opened.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous, 2);
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    checkpointWal(opened.db, 'TRUNCATE');
  } finally {
    opened.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
```

- [ ] **Step 2: Write failing real child-process tests before implementation**

Create `tests/helpers/backup-durability-child.ts` with modes:
- `hold`: open durable DB, print `ready`, keep process alive until stdin closes or timeout;
- `write-commit`: open durable DB, insert one row in a committed transaction, print row id, close cleanly;
- `write-crash`: open durable DB, begin transaction, insert row, print `ready-to-crash`, flush stdout, then wait without committing or closing so the parent can kill the process externally.

Tests in `tests/backup-durability.test.ts` must use `spawn(process.execPath, [helper, mode, dbPath])`, never mock `child_process`.

Required tests:
1. while `hold` is alive, a second `openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 })` rejects with `database_process_locked`; after child clean exit, acquisition succeeds;
2. two child writers cannot both hold the process lock;
3. `write-commit` then kill/restart proves committed row exists and `PRAGMA integrity_check` is `ok`;
4. power-loss/crash rehearsal: after `ready-to-crash`, the parent force-kills the child (`taskkill /PID <pid> /T /F` on Windows, `kill -9` on POSIX), then proves the uncommitted row does not exist after restart, database opens, integrity is `ok`, WAL recovery does not require manual intervention, and lock can be reacquired;
5. on clean close, sidecar lifecycle is explicit: `-wal` is checkpointed/truncated or absent, `-shm`/`-wal` are never treated as independent backup artifacts, and lock DB files are not copied into backup roots;
6. busy retry test performs concurrent writers and verifies no unhandled `database is locked` failure for workload bounded inside configured timeout.

- [ ] **Step 3: Run tests and watch them fail**

Run: `node --test tests/backup-durability.test.ts`
Expected: FAIL because `src/db/durability.ts` does not exist.

- [ ] **Step 4: Implement durable module**

Implement the exact contract above. Keep the lock implementation small and synchronous. Do not use PID existence to invalidate locks. Do not delete lock files while any process may hold them. Do not copy raw `-wal`, `-shm`, `-journal`, or lock database files as backups.

- [ ] **Step 5: Integrate production entry points**

In `src/server/index.ts`, `src/backup/cli.ts`, and `src/receivable-reminders/cli.ts`, replace file-backed `new DatabaseSync(path)` startup with `openDurableKasirDatabase`. Preserve existing migration/seed ordering. Ensure every `finally`/shutdown path invokes the idempotent close contract. Do not alter `:memory:` test construction. Wrap the outer transactional unit of migration application and existing backup mutation operations in `withSqliteBusyRetry`; do not retry individual statements inside a transaction and do not catch non-busy errors.

- [ ] **Step 6: Negative tests**

Add tests proving: invalid lock timeout (`<=0`, non-integer, >60_000) throws before touching files; lock database corruption fails closed; refusing `:memory:`; close is idempotent; no warning/degrade path switches to `synchronous=NORMAL`.

- [ ] **Step 7: Verification and commit**

Run: `node --test tests/backup-durability.test.ts`
Expected: PASS.
Run: `npm run verify`
Expected: PASS.

```bash
git add src/db/durability.ts tests/helpers/backup-durability-child.ts tests/backup-durability.test.ts src/server/index.ts src/backup/cli.ts src/receivable-reminders/cli.ts src/db/schema.ts src/backup/service.ts
git commit -m "feat: enforce durable sqlite process contract"
```

**Gate-stop:** if child-process lock or power-loss rehearsal is flaky on the pinned Windows/runtime target, stop. Do not weaken the test, reduce synchronous, replace the real child process with a mock, or claim durability.

**Definition of done:** WAL+FULL is verified by readback, single-writer process lock is proven by real processes, crash rehearsal passes, shutdown/handle closure is deterministic, sidecars are contractually excluded from backup copy logic, and `npm run verify` is green.

---

### Task 3: Capability matrix, service actors, permission names

**Files:**
- Create: `src/backup/service-actor.ts`, `src/backup/capability-matrix.ts`, `tests/backup-capability-matrix.test.ts`
- Modify: `src/identity/permission-registry.ts`, `src/backup/service.ts`, `tests/identity-permissions.test.ts`

**Interfaces:**
- Produces:

```ts
export type BackupServiceActorId = 'backup.scheduler' | 'backup.verifier';
export interface BackupServiceActor extends ActorContext {
  serviceActorId: BackupServiceActorId;
}
export function backupServiceActor(id: BackupServiceActorId): BackupServiceActor;
export function isBackupServiceActor(actor: ActorContext): actor is BackupServiceActor;

export type BackupCapability =
  | 'automatic_create' | 'manual_create' | 'read_metadata' | 'verify' | 'drill'
  | 'copy_tracked_local' | 'write_approved_encrypted_copy' | 'retention_hold'
  | 'export_bytes' | 'restore' | 'remote_restore';
export function assertBackupCapability(
  db: DatabaseSync,
  actor: ActorContext,
  capability: BackupCapability,
  context?: { approvedDestinationId?: string; operation?: string },
): void;
```

- Consumed by: existing service authorization, scheduler, copy orchestration, drill, retention, continuity.

Owner-adopted matrix to encode exactly:

| Capability | Permission key | Human minimum | Service actor | Approval | Remote boundary |
|---|---|---|---|---|---|
| automatic create | `backup.create` | n/a | `backup.scheduler` only | no human approval for scheduled creation | local service only |
| manual create | `backup.create` | owner/admin explicit | forbidden for service manual surface | owner/admin permission | remote-restricted |
| list/read metadata | `backup.read` | owner/admin explicit | `backup.verifier` metadata-only | no | remote-restricted |
| verify | `backup.verify` | owner/admin explicit | `backup.verifier` writes verification evidence only | no | remote-restricted |
| drill | `backup.drill` | owner/admin through sealed black-box verifier | no direct scheduler drill unless explicitly invoked by operator harness | owner/admin operation | local-only substrate |
| tracked local copy | `backup.copy` | owner/admin explicit | not scheduler plaintext copy | no | local-only |
| write approved encrypted copy | `backup.copy` | owner/admin | `backup.scheduler` may write only registered active owner-approved destinations and only encrypted package files | destination owner approval prerequisite | local approved media only |
| retention/investigation hold | `backup.retention_hold` | owner-only | forbidden | owner action audited | remote-restricted |
| export bytes off-device | `backup.export` | owner/owner-approved only when future export implementation exists | forbidden | owner approval required by future implementation | remote-restricted; remains reserved-future/no route here |
| restore production | `backup.restore` | owner-only/owner-approved admin in later activation lane | forbidden | owner/owner approval | local-only; remote restore rejected |
| remote restore | none | rejected in V1 | forbidden | no approval can substitute for missing structural capability | rejected |

- [ ] **Step 1: Write failing matrix tests**

```ts
test('backup.scheduler can automatic-create but cannot restore export or plaintext-copy', () => {
  const scheduler = backupServiceActor('backup.scheduler');
  assert.equal(scheduler.userId, 'service:backup.scheduler');
  assert.doesNotThrow(() => assertBackupCapability(db, scheduler, 'automatic_create'));
  for (const capability of ['restore', 'export_bytes', 'copy_tracked_local', 'remote_restore'] as const) {
    assert.throws(() => assertBackupCapability(db, scheduler, capability), /service actor .* cannot/i);
  }
});

test('remote restore is structurally rejected even for owner', () => {
  assert.throws(() => assertBackupCapability(db, ownerActor, 'remote_restore'), /remote restore is rejected/i);
});
```

- [ ] **Step 2: Run and watch fail**

Run: `node --test tests/backup-capability-matrix.test.ts`
Expected: FAIL because module/permission key do not exist.

- [ ] **Step 3: Implement matrix and service actors**

`backupServiceActor` returns a frozen object shaped like `ActorContext` for audit compatibility:

```ts
{
  userId: `service:${id}`, username: id, displayName: id,
  sessionId: `service:${id}`, deviceId: 'service-local', deviceType: 'backoffice',
  locationId: null, roles: [], isRemote: false, authVersion: 0, credentialKind: 'password', serviceActorId: id,
}
```

This is audit representation, not a login account. Do not insert it into `auth_users`. `writeAuditEvent` accepts it structurally because `audit_events.actor_user_id` is non-FK metadata.

Implement authorization as a backup-specific guard: service actors use the hard-coded least-privilege matrix; humans use existing `requireCapability`. `backup.scheduler` may use `automatic_create` and `write_approved_encrypted_copy` only; `backup.verifier` may use read/verify/drill-evidence only. `remote_restore` always throws before permission lookup. `export_bytes` always throws `backup_export_not_implemented` in this substrate even if registry metadata exists for future use.

- [ ] **Step 4: Update registry and service authorization**

Add permission definition `{ key: 'backup.retention_hold', ..., status: 'active', remoteRestricted: true }`. Add internal surfaces for scheduler, verifier, retention hold, catalog/copy orchestration. Do not add a route for `backup.export` or remote restore. Replace the private `authorize` behavior in `src/backup/service.ts` with matrix-aware authorization while preserving current human behavior.

- [ ] **Step 5: Negative tests**

Cover: cashier denied; scheduler cannot read arbitrary plaintext copy bytes; verifier cannot copy/restore/export; service actor cannot be constructed with unknown id; human admin without exact key denied; remote actor denied for remote-restricted backup operations under existing rules; denial audit contains service id or user id but no secret material.

- [ ] **Step 6: Verification and commit**

Run: `node --test tests/backup-capability-matrix.test.ts tests/identity-permissions.test.ts tests/backup-restore.test.ts`
Expected: PASS.
Run: `npm run verify`
Expected: PASS.

```bash
git add src/backup/service-actor.ts src/backup/capability-matrix.ts src/identity/permission-registry.ts src/backup/service.ts tests/backup-capability-matrix.test.ts tests/identity-permissions.test.ts
git commit -m "feat: encode backup capability matrix"
```

**Gate-stop:** stop if implementing service attribution requires weakening audit shape or creating a login-capable service user. Service actors must not be able to authenticate.

**Definition of done:** exact owner matrix is encoded in one module, service attribution is auditable, `backup.retention_hold` is active, `backup.export` remains reserved/unimplemented, remote restore is structurally impossible, and human behavior regression tests pass.

---

### Task 4: Envelope encryption and owner recovery public-key registration

**Files:**
- Create: `src/backup/key-management.ts`, `src/backup/crypto-envelope.ts`, `docs/runbooks/backup-key-custody.md`, `tests/backup-crypto-envelope.test.ts`, `tests/backup-key-management.test.ts`

**Interfaces:**
- Produces:

```ts
export interface BackupKeyEpoch {
  id: string;
  keyKind: 'recovery' | 'signing';
  publicKeyPem: string;
  publicKeyFingerprint: string;
  status: 'active' | 'retired' | 'compromised';
  ownerDecisionRef: string;
}
export interface BackupKeyCustodyAttestationInput {
  copyLabel: string;
  storageClass: 'offline_usb' | 'paper_backup' | 'hardware_token' | 'owner_controlled_other';
  custodianLabel: string;
  separationAssertion: string;
}
export function registerBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyKind: 'recovery' | 'signing'; publicKeyPem: string; ownerDecisionRef: string;
  custodyCopies?: readonly BackupKeyCustodyAttestationInput[];
}): BackupKeyEpoch;
export function retireBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyEpochId: string; outcome: 'retired' | 'compromised'; reason: string; ownerDecisionRef: string;
}): BackupKeyEpoch;
export function rotateBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyKind: 'recovery' | 'signing'; newPublicKeyPem: string; ownerDecisionRef: string;
  custodyCopies?: readonly BackupKeyCustodyAttestationInput[];
  retirementReason: string;
}): { retired: BackupKeyEpoch; active: BackupKeyEpoch };
export function activeBackupKey(db: DatabaseSync, keyKind: 'recovery' | 'signing'): BackupKeyEpoch;

export interface EncryptionEnvelope {
  formatVersion: 1;
  algorithm: 'RSA_OAEP_SHA256+AES_256_GCM';
  recipientKeyFingerprint: string;
  keyEpochId: string;
  ivBase64: string;
  wrappedDekBase64: string;
  ciphertextSha256: string;
  plaintextSha256: string;
  plaintextBytes: number;
}
export function encryptSnapshotBytes(input: {
  plaintext: Uint8Array; recipientPublicKeyPem: string; recipientKeyFingerprint: string; keyEpochId: string;
}): { packageBytes: Uint8Array; envelope: EncryptionEnvelope };
export function decryptSnapshotBytes(input: {
  packageBytes: Uint8Array; ownerRecoveryPrivateKeyPem: string;
}): { plaintext: Uint8Array; envelope: EncryptionEnvelope };
```

Package binary format exact:
1. bytes 0–7: ASCII magic `KSBRP01\0`;
2. bytes 8–11: unsigned big-endian uint32 canonical JSON header byte length;
3. canonical JSON header containing exactly the `EncryptionEnvelope` fields, including the caller-supplied `keyEpochId`;
4. remaining bytes: AES-256-GCM ciphertext concatenated with the 16-byte authentication tag.

Crypto exact behavior: generate random 32-byte DEK per backup; random 12-byte IV; AES-256-GCM plaintext; wrap DEK using RSA `publicEncrypt` with `RSA_PKCS1_OAEP_PADDING` and `oaepHash: 'sha256'`; fingerprint is SHA-256 of SubjectPublicKeyInfo DER bytes. Decrypt unwraps with the explicitly supplied owner private key, verifies tag through AES-GCM, then verifies plaintext hash/byte length before returning.

Recovery-key registration exact custody rule: for `keyKind='recovery'`, `custodyCopies` is mandatory and must contain at least two distinct `copyLabel` values with distinct storage classes or distinct custodian labels. Registration, custody attestation rows, and audit commit in one transaction. Labels are non-secret physical-location labels such as `owner-safe-usb-a` and `shop-lockbox-usb-b`; they must not contain the private key, seed phrase, passphrase, or full path. Signing keys use the same epoch/retirement machinery but do not satisfy recovery-key custody and cannot be registered as recovery keys. `retireBackupPublicKey` never deletes the public key row because old backups still need verification; it marks `retired` or `compromised`, clears active status by state transition, and requires a non-empty reason plus owner decision reference. Rotation is therefore one atomic `rotateBackupPublicKey` transaction: validate the new public key/custody input in memory, transition the prior active epoch to `retired`, insert the new active epoch with custody evidence, keep old public metadata for verification, and record both audit events. The ordering avoids the partial unique-index conflict; any later failure rolls back the entire transaction, so there is no durable zero-active-key gap and no durable two-active-key conflict.

- [ ] **Step 1: Write failing key registration tests**

Generate keys in-test:

```ts
const recovery = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const epoch = registerBackupPublicKey(db, owner, {
  keyKind: 'recovery', publicKeyPem: recovery.publicKey, ownerDecisionRef: 'ADR-0019-BR-G4',
  custodyCopies: [
    { copyLabel: 'owner-safe-usb-a', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.' },
    { copyLabel: 'shop-lockbox-usb-b', storageClass: 'offline_usb', custodianLabel: 'shop-lockbox', separationAssertion: 'Stored in shop lockbox, physically separated from owner home recovery copy.' },
  ],
});
assert.equal(epoch.status, 'active');
assert.match(epoch.publicKeyFingerprint, /^[0-9a-f]{64}$/);
assert.throws(() => registerBackupPublicKey(db, owner, {
  keyKind: 'recovery', publicKeyPem: recovery.publicKey, ownerDecisionRef: 'duplicate',
  custodyCopies: [
    { copyLabel: 'third-copy', storageClass: 'paper_backup', custodianLabel: 'owner', separationAssertion: 'Third copy stored in a separate sealed paper backup location.' },
    { copyLabel: 'fourth-copy', storageClass: 'hardware_token', custodianLabel: 'owner', separationAssertion: 'Fourth copy stored on a separate hardware token controlled by owner.' },
  ],
}), /active key epoch/i);
```

Negative tests: cashier denied; private-key PEM rejected; malformed PEM rejected; empty owner decision ref rejected; registering second key requires atomic rotation rather than silent replacement; recovery registration with zero/one custody copy, duplicate copy labels, or non-separated assertions is rejected; rotation rolls back completely when new-key validation fails; retired/compromised keys remain available for historical verification but cannot encrypt/sign new backups.

- [ ] **Step 2: Write failing encryption round-trip and tamper tests**

Required cases:
1. round-trip preserves bytes and hash;
2. two encryptions of same plaintext produce different wrapped DEK/IV/ciphertext;
3. wrong private key fails;
4. one-byte ciphertext tamper fails authentication;
5. header hash manipulation fails;
6. truncated package fails before allocation/copy beyond declared length;
7. magic/version/algorithm mismatch fails;
8. plaintext hash/byte mismatch after decrypt fails closed;
9. package contains no literal plaintext fixture bytes for a small unique canary.

- [ ] **Step 3: Run and watch fail**

Run: `node --test tests/backup-key-management.test.ts tests/backup-crypto-envelope.test.ts`
Expected: FAIL because modules do not exist.

- [ ] **Step 4: Implement key management and envelope codec**

Use only `node:crypto`. Validate key type by `keyKind`: recovery keys must be RSA SPKI public keys with modulus at least 3072 bits; signing keys must be Ed25519 SPKI public keys. Reject any PEM labeled or parseable as private key. Implement `retireBackupPublicKey` and atomic `rotateBackupPublicKey` exactly as specified above. Never serialize private keys. Do not log wrapped DEK bytes; store only SHA-256 of wrapped DEK in protection metadata. Use canonical JSON helper for header; reject oversized headers before parsing.

Create `docs/runbooks/backup-key-custody.md` with exactly these sections and operational decision flow: `Purpose and non-activation boundary`; `Recovery key creation witness checklist`; `Two separated recovery-copy custody attestation`; `Scheduled rotation`; `Lost copy response`; `Suspected compromise response`; `Owner death/unavailability escalation`; `Evidence retention`. The runbook must state that loss of one copy means create/attest a replacement copy and review the remaining copy; suspected compromise means rotate atomically, mark the old epoch compromised, preserve old public metadata for verification, and open an incident; loss of all recovery copies means existing encrypted backups are not decryptable by design and production activation remains blocked. It must prohibit storing plaintext private keys in the database, backup directory, audit log, CLI arguments, cloud notes, screenshots, or chat/ticket text.

- [ ] **Step 5: Secret-boundary test**

Use canary strings for plaintext DEK fixture pattern and owner private key. Capture thrown errors/audit rows in a failed registration/decrypt path and assert none contain the private key or raw DEK/canary. Audit JSON must not include PEM bodies; it may include fingerprint, key kind, status, and owner decision ref.

- [ ] **Step 6: Verification and commit**

Run focused tests, then `npm run verify`.

```bash
git add src/backup/key-management.ts src/backup/crypto-envelope.ts docs/runbooks/backup-key-custody.md tests/backup-key-management.test.ts tests/backup-crypto-envelope.test.ts
git commit -m "feat: add backup envelope encryption"
```

**Gate-stop:** stop if RSA-OAEP/AES-GCM cannot be implemented with Node standard crypto on the pinned runtime, or if tests cannot prove tamper failure deterministically. Do not add an unaudited crypto dependency as a shortcut.

**Definition of done:** random DEK per backup is wrapped to owner public key; host needs no private key for encryption; decrypt is possible only with explicit owner key input; negative tamper/wrong-key tests pass; no private key or DEK is stored or logged.

---

### Task 5: Protected manifest v2, Ed25519 signing, catalog authenticity anchor

**Files:**
- Create: `src/backup/manifest.ts`, `src/backup/signing.ts`, `src/backup/catalog.ts`, `src/backup/protected-service.ts`, `tests/backup-protected-package.test.ts`, `tests/backup-authenticity.test.ts`
- Modify: `src/backup/service.ts`

**Interfaces:**
- Produces:

```ts
export interface BackupArtifactBlobRef {
  sha256: string;
  byteSize: number;
  state: 'active' | 'quarantined';
  referencedAttachmentCount: number;
  tombstonedAttachmentCount: number;
}
export interface BackupArtifactSetManifest {
  artifactSetId: 'attachment-external-bytes';
  formatVersion: 1;
  installationId: string;
  storeFormatVersion: 1;
  storeFingerprint: string;
  blobCount: number;
  totalBytes: number;
  blobIndexSha256: string;
  blobs?: readonly BackupArtifactBlobRef[];
  createdAt: string;
  encryptionPosture: 'plaintext_internal_protected_root_only';
  authenticityPosture: 'signed_by_parent_manifest';
  provenancePosture: 'anchored_with_parent_manifest';
  copyCustody: {
    inheritsParentCustody: true;
    custodyEventsRequired: true;
  };
  copyStatus: 'interface_only_not_copied' | 'copied' | 'verified';
}
export interface BackupArtifactProvider {
  artifactSetId: 'attachment-external-bytes';
  collectManifest(input: { installationId: string; createdAt: string; snapshotPath: string; databaseSnapshotSha256: string }): BackupArtifactSetManifest;
}
export interface BackupManifestV2 {
  formatVersion: 2;
  backupId: string;
  installationId: string;
  createdAt: string;
  kind: 'manual' | 'scheduled' | 'pre_update' | 'pre_restore' | 'drill';
  appVersion: string;
  schemaVersion: number;
  snapshotSha256: string;
  snapshotBytes: number;
  payloadSha256: string;
  payloadBytes: number;
  encryption: {
    algorithm: 'RSA_OAEP_SHA256+AES_256_GCM';
    recipientKeyFingerprint: string;
    recoveryKeyEpochId: string;
  };
  authenticity: {
    signatureAlgorithm: 'Ed25519';
    signingKeyFingerprint: string;
    signingKeyEpochId: string;
    signedManifestSha256: string;
  };
  artifactCoverage: 'database_only_no_external_bytes_claimed' | 'database_plus_interface_manifest_only' | 'database_plus_external_bytes';
  artifactSets: readonly BackupArtifactSetManifest[];
  copyCustody: { custodyRequired: true; catalogAnchorRequired: true };
}
export interface BackupSigner {
  keyEpochId: string;
  publicKeyFingerprint: string;
  signPayload(payload: unknown): string;
}
export function createEd25519Signer(input: { privateKeyPem: string; keyEpochId: string }): BackupSigner;
export function verifyEd25519Payload(payload: unknown, signatureBase64: string, publicKeyPem: string): boolean;
export function createProtectedBackup(db: DatabaseSync, actor: ActorContext, options: {
  backupRoot: string; kind: 'manual' | 'scheduled' | 'pre_update' | 'pre_restore' | 'drill'; appVersion: string;
  signer: BackupSigner; artifactProviders?: readonly BackupArtifactProvider[];
}): BackupRecord;
export interface ProtectedVerificationResult {
  id: string;
  backupId: string;
  copyPackageId: string | null;
  verificationKind: 'protected_package' | 'catalog_anchor' | 'copy_package' | 'restore_file_drill' | 'tamper_negative';
  result: 'pass' | 'fail' | 'blocked';
  payloadHashMatch: boolean | null;
  manifestHashMatch: boolean | null;
  signatureValid: boolean | null;
  catalogAnchorValid: boolean | null;
  artifactScanResult: 'pass' | 'skipped_interface_only' | 'fail' | null;
  reason: string | null;
}
export function verifyProtectedBackupAuthenticity(db: DatabaseSync, actor: ActorContext, backupId: string, options: {
  catalogPath: string;
}): ProtectedVerificationResult;
export interface BackupCatalogConfig {
  id: string;
  catalogPath: string;
  ownerControlled: boolean;
  writeProtected: boolean;
  offsiteOrSeparated: boolean;
  active: boolean;
  ownerApproved: boolean;
  ownerDecisionRef: string;
}
export function configureBackupCatalog(db: DatabaseSync, actor: ActorContext, input: {
  catalogPath: string;
  ownerControlled: boolean;
  writeProtected: boolean;
  offsiteOrSeparated: boolean;
  ownerDecisionRef: string;
  ownerApproval: true;
}): BackupCatalogConfig;
```

- Consumed by: scheduler, copy orchestration, restore drill.

Manifest v2 canonical rules:
- `snapshotSha256` commits to plaintext snapshot internal identity;
- `payloadSha256` commits to exact encrypted package bytes;
- `artifactSets` is empty in the database-only substrate or contains interface manifests from Task 6;
- no private key, wrapped DEK, plaintext DEK, raw storage root secret, provider token, or attachment byte content appears;
- canonical JSON hash is computed with existing `canonicalPayloadHash`;
- signing input is exact UTF-8 bytes of the canonical JSON serialization of the complete manifest object. The signature is detached in `.sig`; it is not added to the object being signed. `signedManifestSha256` is the lowercase hex SHA-256 of those exact bytes. Verification must re-canonicalize the parsed manifest, compare both canonical bytes/hash and Ed25519 signature, reject unknown fields, and reject a manifest whose file bytes differ from canonical serialization even if the semantic object matches.

Catalog configuration exact: before any anchor can be written or trusted, owner registers a `backup_catalog_configs` row through `configureBackupCatalog`. `configureBackupCatalog` is owner-only and throws unless `ownerControlled`, `writeProtected`, `offsiteOrSeparated`, and literal `ownerApproval` are all true; when valid it atomically writes `active=1` and `owner_approved=1`. Schema defaults remain inactive/unapproved so direct partial inserts cannot silently become trusted. The trusted row must have `owner_controlled=1`, `write_protected=1`, `offsite_or_separated=1`, `active=1`, and `owner_approved=1`. `verifyProtectedBackupAuthenticity` treats `options.catalogPath` as untrusted input until it exactly matches the canonical path of one active approved config row. A path with no such row, a retired row, or any zero posture flag is refused before signature verification. This substrate does not implement network/cloud catalog transport; the owner-approved separated catalog can be removable/write-protected local media for tests.

Catalog format exact: append-only JSONL. Each line is canonical JSON of:

```ts
{
  formatVersion: 1,
  anchorKind: 'manifest' | 'verification',
  backupId,
  installationId,
  anchoredAt,
  anchorPayloadSha256,
  signature,
  signingKeyFingerprint,
}
```

- [ ] **Step 1: Write failing manifest/signing tests**

Test manifest shape exactness, canonical hash stability, unknown-field rejection, artifact coverage enum rejection, missing signature key rejection, wrong public key verification failure, and signature invalidation after one-character manifest mutation.

- [ ] **Step 2: Write failing protected backup/authenticity tests**

Use test RSA recovery keypair and Ed25519 signing keypair. Required flow:
1. register public keys;
2. configure an owner-approved write-protected/separated catalog and prove false posture flags or non-owner configuration throw;
3. create protected backup through service actor or owner depending operation;
4. assert `.sqlite` plaintext exists only under internal protected root while `.ksbrpkg`, `.manifest.v2.json`, `.sig` exist;
5. assert inventory manifest is format v2 and `authenticityStatus` initially `unverified`;
6. write/verify catalog anchor and status becomes `verified` only after signature + catalog hash match;
7. tamper manifest file, payload byte, signature file, or catalog line; verification returns/records `failed` and `prepareRestoreIncarnation` remains refused;
8. missing/unapproved catalog configuration or missing catalog anchor means `unverified`/blocked, never silent pass.

- [ ] **Step 3: Run and watch fail**

Run: `node --test tests/backup-protected-package.test.ts tests/backup-authenticity.test.ts`
Expected: FAIL because protected service does not exist.

- [ ] **Step 4: Implement modules**

Implement protected creation as one transactionally consistent artifact operation: create internal snapshot through existing snapshot primitive, encrypt bytes, write package/manifest/signature with `wx`, insert inventory/protection rows and audit in one DB transaction, and clean partial files on error. Manifest v2 is written once; never mutate it in place. Verification appends new rows to `backup_protected_verifications`; it does not rewrite evidence and does not use the legacy v11 `backup_verifications` CHECK-constrained kinds for protected package/catalog/copy verification.

Implement catalog writer using local path validation, append-only JSONL, flush/fsync before reporting written, and exact line canonicalization. Implement catalog reading defensively: malformed line, duplicate/conflicting backup id/hash, wrong installation, wrong signature, or non-canonical ordering fails verification.

- [ ] **Step 5: Negative and secret-boundary tests**

Cover attacker-controlled manifest/hash substitution, catalog rollback to an older valid line, mismatched signing key epoch, retired/compromised signing key, missing signature, malformed base64, and catalog path symlink escape. Assert errors/audit do not include signing private key or owner recovery private key.

- [ ] **Step 6: Verification and commit**

Run focused tests then `npm run verify`.

```bash
git add src/backup/manifest.ts src/backup/signing.ts src/backup/catalog.ts src/backup/protected-service.ts src/backup/service.ts tests/backup-protected-package.test.ts tests/backup-authenticity.test.ts
git commit -m "feat: sign and anchor protected backups"
```

**Gate-stop:** stop if catalog write cannot be made append-only/fsynced on target media or signature semantics cannot bind the exact manifest bytes. Do not substitute plaintext hash-only authenticity.

**Definition of done:** every protected backup has manifest v2, encrypted payload hash, Ed25519 signature, catalog anchor path/status, tamper negative rejection, immutable verification evidence, and no authenticity claim without catalog proof.

---

### Task 6: Artifact-scope extensibility interface for attachment bytes

**Files:**
- Create: `src/backup/artifact-provider.ts`, `src/backup/attachment-artifact-provider.ts`, `tests/backup-artifact-provider.test.ts`
- Modify: `src/backup/manifest.ts`, `src/backup/protected-service.ts`

**Interfaces:**
- Produces:

```ts
export interface BackupArtifactBlobRef {
  sha256: string;
  byteSize: number;
  state: 'active' | 'quarantined';
  referencedAttachmentCount: number;
  tombstonedAttachmentCount: number;
}
export interface BackupArtifactSetManifest {
  artifactSetId: 'attachment-external-bytes';
  formatVersion: 1;
  installationId: string;
  storeFormatVersion: 1;
  storeFingerprint: string;
  blobCount: number;
  totalBytes: number;
  blobIndexSha256: string;
  blobs?: readonly BackupArtifactBlobRef[];
  createdAt: string;
  encryptionPosture: 'plaintext_internal_protected_root_only';
  authenticityPosture: 'signed_by_parent_manifest';
  provenancePosture: 'anchored_with_parent_manifest';
  copyCustody: {
    inheritsParentCustody: true;
    custodyEventsRequired: true;
  };
  copyStatus: 'interface_only_not_copied' | 'copied' | 'verified';
}
export interface BackupArtifactProvider {
  artifactSetId: 'attachment-external-bytes';
  collectManifest(input: { installationId: string; createdAt: string; snapshotPath: string; databaseSnapshotSha256: string }): BackupArtifactSetManifest;
}
export function createAttachmentArtifactManifestProvider(db: DatabaseSync, input: {
  storeFingerprint: string;
}): BackupArtifactProvider;
```

- Consumed by: manifest v2 builder/protected backup creation. Later attachment backup lane will add byte copier/verifier implementations behind the same manifest contract.

Rules:
- hash-of-index is canonical SHA-256 over canonical JSON array of per-blob `{sha256, byteSize, state}` sorted by `sha256`;
- include `blobs` only for small/test fixtures; production manifests may use hash-of-index to avoid oversized manifests;
- `storeFingerprint` is non-secret installation/store identity material, never raw absolute path if path is sensitive; use SHA-256 of canonical store identity inputs;
- `copyStatus` is always `interface_only_not_copied` in this task. `database_plus_external_bytes` is forbidden here;
- absence of attachment tables is not an error after schema v18 because they exist; inability to read them is a substrate failure, not silent empty coverage.

- [ ] **Step 1: Write failing tests**

Tests must cover deterministic hash-of-index ordering, byte/count changes changing hash, quarantine state inclusion, path/secret exclusion, and manifest integration:

```ts
const protectedBackup = createProtectedBackup(db, owner, {
  backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test', signer,
  artifactProviders: [createAttachmentArtifactManifestProvider(db, { storeFingerprint: 'f'.repeat(64) })],
});
const manifest = JSON.parse(protectedBackup.manifestJson) as BackupManifestV2;
assert.equal(manifest.formatVersion, 2);
assert.equal(manifest.artifactCoverage, 'database_plus_interface_manifest_only');
assert.equal(manifest.artifactSets[0].copyStatus, 'interface_only_not_copied');
assert.equal(manifest.artifactSets[0].artifactSetId, 'attachment-external-bytes');
```

- [ ] **Step 2: Negative tests**

Prove malformed blob hash/negative byte size/unknown state in a corrupted fixture causes provider failure rather than silent omission; absent provider yields `database_only_no_external_bytes_claimed`; any provider attempting to return `copied`/`verified` in this task is rejected; restore drill later must not treat interface-only manifest as byte coverage.

- [ ] **Step 3: Run fail, implement, run pass**

Run focused test before implementation and after implementation. Then `npm run typecheck`.

- [ ] **Step 4: Commit**

```bash
git add src/backup/artifact-provider.ts src/backup/attachment-artifact-provider.ts src/backup/manifest.ts src/backup/protected-service.ts tests/backup-artifact-provider.test.ts
git commit -m "feat: add backup artifact manifest interface"
```

**Gate-stop:** stop if anyone asks to copy attachment bytes here. Byte replication/retention interaction belongs to the later attachment backup task and remains unimplemented.

**Definition of done:** manifest v2 can honestly carry attachment external-byte index metadata, attachment byte coverage is not falsely claimed, interface types are stable for the later implementation, and negative tests prove no silent coverage gap.

---

### Task 7: Snapshot scheduler tick and tiered staleness monitoring

**Files:**
- Create: `src/backup/scheduler.ts`, `src/backup/staleness.ts`, `tests/backup-scheduler.test.ts`, `tests/backup-staleness.test.ts`
- Modify: `src/backup/cli.ts`, `src/server/http.ts` only for metadata/status read model if needed

**Interfaces:**
- Produces:

```ts
export interface BackupSchedulerConfig {
  enabled: boolean;
  snapshotIntervalMinutes: number;
  secondMediaLagMinutes: number;
  offlineOffsiteGraceMinutes: number;
  dailyCopyTargetHourLocal: number;
}
export function configureBackupScheduler(db: DatabaseSync, actor: ActorContext, input: BackupSchedulerConfig): BackupSchedulerConfig;
export function runBackupSchedulerTick(db: DatabaseSync, options: {
  now: Date; backupRoot: string; appVersion: string; signer: BackupSigner; triggerKind?: 'manual_cli' | 'scheduled_tick' | 'startup_catchup';
}): { status: string; backupId?: string; reason?: string };

export type BackupStalenessTier = 'local_snapshot' | 'second_media' | 'offline_or_offsite';
export interface BackupStalenessStatus {
  tier: BackupStalenessTier;
  state: 'fresh' | 'missed' | 'unknown_disabled' | 'no_infrastructure';
  dueAt: string | null;
  latestRelevantAt: string | null;
  lagMinutes: number | null;
  reason: string;
}
export function evaluateBackupStaleness(db: DatabaseSync, now: Date): BackupStalenessStatus[];
export function recordBackupStalenessTransitions(db: DatabaseSync, now: Date): BackupStalenessStatus[];
```

- Consumed by: CLI/status surface and copy orchestration.

Behavior exact:
- scheduler state default disabled; enabling requires owner/admin with `backup.create` and is audited;
- interval must be integer 15–1440, default 60;
- tick uses `backupServiceActor('backup.scheduler')` and `automatic_create` capability;
- if disabled, write no backup and record `skipped_disabled` only when explicitly invoked manually; do not emit false staleness recovery;
- if due and any prerequisite is missing (active recovery key, signer, protected root, catalog configuration), record `failed_closed` and audit error; do not fall back to plaintext portable backup;
- due calculation uses latest successful scheduled/manual protected backup and monotonic scheduler run id as a clock-rollback cross-check; wall-clock timestamps alone are insufficient;
- local snapshot alert at first missed automated interval; second media at configured lag; offline/offsite at close-of-business/24h plus explicit grace;
- staleness events are transition-only: no duplicate `missed` rows while continuously stale, one `recovered` when fresh evidence appears.

- [ ] **Step 1: Write failing scheduler tests**

Tests: default disabled; invalid interval 14 rejected; enabling audited; not-due tick skips; due tick creates protected backup with `kind='scheduled'` and service attribution; missing key/signer/catalog fails closed; CLI never installs a daemon.

- [ ] **Step 2: Write failing staleness tests**

Use injectable `now` values. Cases: fresh at exact boundary minus one second; missed at boundary; first missed emits one event; continued missed does not duplicate; newer copy emits recovered; no second-media infrastructure is `no_infrastructure` rather than false fresh; disaster RPO derives from verified copy actually usable for disaster, not local snapshot; clock rollback does not erase monotonic sequence evidence.

- [ ] **Step 3: Run fail, implement, pass**

Implement pure staleness evaluator separately from DB event writer so tests can use fixed clock fixtures. Implement one-shot tick only; OS service/systemd/Task Scheduler installation is explicitly out of scope.

- [ ] **Step 4: CLI/status integration**

Add CLI command `scheduler-tick` requiring existing operator authentication secrets through env. Add no production daemon. If status is exposed over HTTP, it is metadata-only under `backup.read` and contains no absolute sensitive paths beyond the existing inventory exposure boundary.

- [ ] **Step 5: Verification and commit**

Run focused tests, then `npm run verify`.

```bash
git add src/backup/scheduler.ts src/backup/staleness.ts src/backup/cli.ts src/server/http.ts tests/backup-scheduler.test.ts tests/backup-staleness.test.ts
git commit -m "feat: add backup scheduler staleness substrate"
```

**Gate-stop:** stop if scheduler implementation cannot attribute service actions distinctly or cannot fail closed when encryption/signing/catalog prerequisites are missing. Do not create plaintext scheduled backups.

**Definition of done:** default is disabled, one-shot due tick creates only protected signed backups, staleness tiers match BR-G1 exactly, alerts are transition-based and monotonic-sequence aware, and no operational service activation exists.

---

### Task 8: Copy orchestration to second media, rotation, custody evidence

**Files:**
- Create: `src/backup/custody.ts`, `src/backup/copy-orchestration.ts`, `src/backup/rotation.ts`, `tests/backup-copy-orchestration.test.ts`, `tests/backup-rotation.test.ts`
- Modify: `src/backup/cli.ts`, `src/backup/scheduler.ts` to invoke replication after successful protected snapshot when configured

**Interfaces:**
- Produces:

```ts
export interface BackupCopyDestination {
  id: string; label: string; kind: 'usb_rotation_a' | 'usb_rotation_b' | 'offline_write_protected' | 'offsite_encrypted' | 'catalog';
  rootPath: string; active: boolean; ownerApproved: boolean; mediaRotationGroup: string | null;
}
export function registerBackupCopyDestination(db: DatabaseSync, actor: ActorContext, input: {
  label: string; kind: BackupCopyDestination['kind']; rootPath: string; mediaRotationGroup?: string; notes?: string;
}): BackupCopyDestination;
export function approveBackupCopyDestination(db: DatabaseSync, actor: ActorContext, destinationId: string): BackupCopyDestination;
export function replicateProtectedBackup(db: DatabaseSync, actor: ActorContext, backupId: string, options?: {
  destinationIds?: readonly string[];
}): BackupCopyPackage[];
export function verifyBackupCopyPackage(db: DatabaseSync, actor: ActorContext, copyPackageId: string): ProtectedVerificationResult;
export interface BackupCopyPackage {
  id: string;
  backupId: string;
  destinationId: string;
  copyRole: 'usb_rotation' | 'offline_write_protected' | 'offsite_encrypted' | 'catalog_anchor';
  packagePath: string;
  manifestPath: string;
  signaturePath: string;
  packageSha256: string;
  packageBytes: number;
  manifestSha256: string;
  status: 'created' | 'verified' | 'failed' | 'quarantined' | 'retirement_pending' | 'retired';
  createdAt: string;
  verifiedAt: string | null;
}
export interface RetentionRotationPlan {
  planId: string;
  generatedAt: string;
  dryRun: true;
  candidates: readonly {
    copyPackageId: string;
    backupId: string;
    coverageClass: 'interval' | 'daily' | 'weekly' | 'monthly' | 'pre_update' | 'pre_restore' | 'drill_evidence' | 'investigation_hold';
    action: 'retain' | 'recommend_retire';
    reason: string;
  }[];
}
export interface RetentionRotationResult {
  planId: string;
  executed: boolean;
  retiredCount: number;
  blockedCount: number;
  custodyEventIds: string[];
}
export function planBackupRetentionRotation(db: DatabaseSync, now: Date): RetentionRotationPlan;
export function executeBackupRetentionRotation(db: DatabaseSync, actor: ActorContext, plan: RetentionRotationPlan, input: {
  execute: false | true; reason: string;
}): RetentionRotationResult;
export interface ProductionMediaFloorStatus {
  internalDiskCopyPresent: boolean;
  dedicatedUsbRotationCount: number;
  offlineWriteProtectedOrOffsiteEncryptedCopyPresent: boolean;
  meetsOwnerFloor: boolean;
  blockingReasons: string[];
}
export function evaluateProductionMediaFloor(db: DatabaseSync, now: Date): ProductionMediaFloorStatus;
```

Custody event hash exact: `event_hash = SHA256(canonicalJson({backupId, copyPackageId, eventType, actorKind, actorId, occurredAt, previousEventHash, evidence}))`; `previousEventHash` is the prior event hash for the same backup chain or null for first. Verification reports first hash break; it never repairs history.

Copy behavior exact:
- destination registration creates inactive/unapproved rows; only owner can approve; `approveBackupCopyDestination` revalidates the canonical local path and kind, then sets `owner_approved=1` and `active=1` in the same transaction (there is no silent auto-activation at registration); service can write only active+approved rows;
- scheduler replication copies only `.ksbrpkg`, `.manifest.v2.json`, `.sig`, and catalog metadata files needed for verification — never plaintext `.sqlite`;
- writes use new unique temporary names and atomic rename within destination directory where supported; reread hash/byte verification is mandatory before `verified`;
- network paths remain refused in this substrate; `offsite_encrypted` is an approved encrypted package destination type but cloud/rclone transport is not implemented;
- at least two distinct active/approved `usb_rotation_a`/`usb_rotation_b` destinations plus at least one verified offline/write-protected/versioned or offsite encrypted copy are required for `evaluateProductionMediaFloor(...).meetsOwnerFloor=true`; absence does not block local substrate tests, but every status/report must return `meetsOwnerFloor=false` with exact blocking reasons and must not claim production disaster readiness;
- rotation plan defaults dry-run. Actual deletion/retirement requires explicit owner actor, non-empty reason, and `execute: true`; pre-update/pre-restore/drill evidence/investigation hold and any package referenced by a retained manifest are never deleted.

Retention exact coverage: interval snapshots cover trailing 48 hours; daily coverage 14 days; weekly coverage 8 weeks; monthly coverage 12 months where storage permits. Coverage is time-based, not file-count-based. Pre-update snapshots survive until explicit owner release outside this substrate.

- [ ] **Step 1: Write failing custody/copy tests**

Required cases:
1. unapproved destination rejects service replication;
2. scheduler service cannot copy plaintext snapshot path; copy manifest contains no `.sqlite` source path as portable artifact;
3. copied package bytes hash match before status `verified`;
4. tampered copied package fails verification and quarantines copy status;
5. symlink/junction destination escape rejected;
6. custody hash chain verifies and detects deletion/reorder/tamper;
7. two USB rotation identities can rotate in/out with separate custody events;
8. `evaluateProductionMediaFloor` returns false with exact reasons for internal-only, one-USB-only, and no-offline/offsite-copy fixtures, and true only when internal plus two dedicated USB rotation destinations plus one verified offline/write-protected or offsite encrypted copy exist.

- [ ] **Step 2: Write failing rotation tests**

Use deterministic timestamps and fake packages. Cases: 15-minute snapshots do not collapse coverage to file count; daily/weekly/monthly coverage retention; investigation hold blocks deletion; attachment/interface-only manifests are not treated as external byte coverage; retained manifest reference blocks package deletion; dry-run deletes nothing; owner execution writes custody event; non-owner execution denied.

- [ ] **Step 3: Run fail, implement, pass**

Implement copy orchestration using existing local path helpers. Reuse `backup.copy` permission for humans and matrix `write_approved_encrypted_copy` for scheduler. Implement retention planner pure/deterministic; executor separate and explicit.

- [ ] **Step 4: Integrate scheduler replication**

After successful protected snapshot, scheduler attempts approved copy replication. Failure records scheduler/copy error evidence but does not delete the local protected snapshot. No fallback to plaintext. A missing copy destination means `second_media`/`offline_or_offsite` staleness reflects reality.

- [ ] **Step 5: Verification and commit**

Run focused tests then `npm run verify`.

```bash
git add src/backup/custody.ts src/backup/copy-orchestration.ts src/backup/rotation.ts src/backup/scheduler.ts src/backup/cli.ts tests/backup-copy-orchestration.test.ts tests/backup-rotation.test.ts
git commit -m "feat: orchestrate protected backup copies"
```

**Gate-stop:** stop if atomic rename/fsync behavior differs on target removable media or custody chain cannot be verified. Do not implement cloud/rclone/network copy, automatic deletion without explicit execution, or plaintext USB copy.

**Definition of done:** approved encrypted package replication works to local/removable media, rotation/custody is hash-chained and auditable, retention is coverage-time based and dry-run by default, staleness can use verified copy evidence, and no production disaster-recovery claim is emitted.

---

### Task 9: Protected restore drill harness

**Files:**
- Create: `src/backup/restore-drill.ts`, `tests/backup-restore-drill.test.ts`
- Modify: `src/backup/service.ts`, `src/backup/cli.ts`

**Interfaces:**
- Produces:

```ts
export interface ProtectedRestoreDrillResult {
  drillRunId: string;
  backupId: string;
  status: 'pass' | 'fail' | 'blocked';
  authenticityResult: 'pass' | 'fail' | 'blocked';
  artifactScanResult: 'pass' | 'skipped_interface_only' | 'fail';
  negativeTamperResult: 'pass' | 'fail' | 'not_run';
  continuityEnforcementResult: 'pass' | 'fail' | 'not_run';
  semanticCounts: Record<string, number>;
  durationMs: number;
  error: string | null;
}
export function runProtectedRestoreDrill(db: DatabaseSync, actor: ActorContext, backupId: string, options: {
  scratchRoot: string;
  appVersion: string;
  catalogPath: string;
  ownerRecoveryPrivateKeyPem: string;
  artifactProviders?: readonly BackupArtifactProvider[];
  runNegativeTamperCase?: boolean;
}): ProtectedRestoreDrillResult;
```

Harness exact sequence:
1. authorize `backup.drill` through matrix;
2. refuse network/scratch path escape;
3. verify signature + catalog anchor before decrypting;
4. copy encrypted package to scratch, never mutate original;
5. decrypt scratch copy with explicitly supplied owner recovery private key;
6. verify plaintext hash/byte size and manifest binding;
7. strict same schema/app compatibility according to existing V1 posture;
8. open scratch SQLite read-write isolated from production, run `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, installation identity check, semantic counts (`auth_users`, `items`, `movements`, `audit_events`, `payment_allocations`, `sale_documents`, `installation_identity`);
9. evaluate artifact manifests: full-scan when byte providers exist later; in this substrate `interface_only_not_copied` yields `skipped_interface_only`, not pass coverage;
10. run tamper negative case against a second mutated scratch copy when requested; the tampered candidate must be rejected before opening SQLite;
11. verify continuity primitives still fail closed for activation;
12. delete scratch directory best-effort and insert one immutable final drill run row, one `backup_protected_verifications` row with kind `restore_file_drill`, one legacy v11 `backup_verifications` row with kind `restore_file_drill` for compatibility with existing `prepareRestoreIncarnation`, plus audit.

- [ ] **Step 1: Write failing positive drill test**

Create protected backup fixture, run drill with owner private key, assert pass, evidence row, semantic counts, no residual scratch candidate, and `artifactScanResult='skipped_interface_only'` when interface manifest exists.

- [ ] **Step 2: Write failing negative drill tests**

Cases: wrong owner key; tampered payload; tampered manifest; tampered catalog; stale catalog rollback; schema/app mismatch; wrong installation; corrupt SQLite after valid encryption wrapper; missing artifact bytes not licensed as pass; prior authenticity failure blocks `prepareRestoreIncarnation` even with risk acceptance object supplied.

- [ ] **Step 3: Run fail, implement, pass**

Do not pass private key through CLI arguments. CLI drill may read a key file path from an environment variable in a later operator lane; in this substrate tests call service directly and CLI refuses protected drill key input with a clear fail-closed message unless a secure interactive input already exists.

- [ ] **Step 4: Evidence and verification**

Ensure no plaintext remains in scratch after success/failure best effort. Failure to delete scratch does not mark drill failed but is recorded in evidence and returned as a warning field; the original artifact remains immutable. Insert final evidence only once.

- [ ] **Step 5: Verification and commit**

Run focused tests then `npm run verify`.

```bash
git add src/backup/restore-drill.ts src/backup/service.ts src/backup/cli.ts tests/backup-restore-drill.test.ts
git commit -m "feat: add protected restore drill harness"
```

**Gate-stop:** stop if drill requires production database replacement, normal startup, or plaintext portable copies. Do not convert interface-only attachment manifest into attachment coverage.

**Definition of done:** drill is black-box/non-production, authenticity is checked before decrypt/open, tamper negative cases are rejected, semantic and integrity evidence is captured, artifact coverage is honest, and production activation remains impossible.

---

### Task 10: Security-state reconciliation and continuity-mode enforcement

**Files:**
- Create: `src/backup/security-posture.ts`, `src/backup/continuity-mode.ts`, `src/backup/first-trusted-device.ts`, `tests/backup-security-posture.test.ts`, `tests/backup-continuity-mode.test.ts`, `tests/backup-first-trusted-device.test.ts`
- Modify: `src/server/router.ts`, `src/backup/service.ts`, `src/server/http.ts`, `src/identity/device-service.ts`

**Interfaces:**
- Produces:

```ts
export interface RestoreSecurityBaselineResult {
  incarnationId: string;
  sessionsRevoked: number;
  enrollmentsInvalidated: number;
  approvalsInvalidated: number;
  throttleRowsPreserved: number;
  devicesRetained: number;
  devicesRevoked: number;
  credentialRotationRequired: boolean;
}
export function applyRestoreSecurityBaseline(db: DatabaseSync, actor: ActorContext, input: {
  incarnationId: string;
  deviceTrust: readonly { deviceId: string; decision: 'retain_known_unsuspected' | 'revoke' }[];
  throttleDecision: 'preserve_for_owner_review' | 'reapply_documented_delta';
  credentialCompromisePossible: boolean;
  comparatorEvidenceAvailable: boolean;
}): RestoreSecurityBaselineResult;

export interface ContinuityState {
  active: boolean;
  incarnationId: string | null;
  mode: 'fail_closed' | 'counter_sales_with_marker' | 'full_freeze' | null;
  incidentId: string | null;
  smokeTestComplete: boolean;
  releaseAllowed: boolean;
}
export function currentContinuityState(db: DatabaseSync): ContinuityState;
export function assertRouteAllowedInContinuity(db: DatabaseSync, input: {
  actor: ActorContext; method: string; path: string; permission?: string; incidentId?: string;
}): void;
export function releaseContinuityGate(db: DatabaseSync, actor: ActorContext, input: {
  incarnationId: string; markerType: 'restore_gate' | 'security_reconciliation' | 'replay_suppression';
  evidenceId: string;
}): void;

export interface FirstTrustedDeviceReenrollmentInput {
  incarnationId: string;
  ownerUsername: string;
  ownerPassword: string;
  deviceName: string;
  locationId: number | null;
  witnessLabel: string;
  localConsoleAssertion: string;
  operatorAttended: true;
}
export function createFirstTrustedDeviceReenrollment(db: DatabaseSync, input: FirstTrustedDeviceReenrollmentInput): {
  ceremonyId: string;
  enrollmentId: string;
  code: string;
  expiresAt: string;
};
```

Security baseline exact behavior:
- owner-only `backup.restore` capability;
- force revoke all active sessions except the current owner operator session only when that session is explicitly documented as the local recovery console; default tests expect all sessions revoked;
- invalidate unused or ambiguous `auth_device_enrollments` by first copying non-secret row metadata into `restore_security_evidence.evidence_json`, then setting `expires_at` to the transaction timestamp so existing expiry logic refuses use; never delete rows and never expose enrollment codes or hashes beyond the hashes already stored in the table;
- invalidate pending/approved unconsumed approvals through existing lifecycle-safe status transition, never delete;
- copy throttle rows into `restore_security_evidence.evidence_json` before any decision; never clear throttle evidence silently;
- devices retained only when input says `retain_known_unsuspected`; all others revoked with reason;
- credential rotation required when compromise possible or comparator evidence absent; set `must_change_password=1` for affected users rather than editing verifier manually;
- write one audit event with counts and decisions, no secret material.

First trusted device ceremony exact behavior (BR-G13B substrate): owner-only and usable when no trusted device remains. It requires an active restore incarnation, literal `operatorAttended: true`, non-empty witness label, and a local-console assertion of at least 20 characters. Instead of requiring an existing device/session, the function looks up `ownerUsername` among active users holding the active `owner` role and verifies `ownerPassword` with the existing exported `verifyPassword` against that user's stored `password_verifier`; failure throws the same generic ceremony authentication error whether the user, owner role, or password is wrong. The password is never logged, persisted, audited, returned, or accepted as a CLI positional argument. After verification the function constructs an audit-only owner `ActorContext` with `sessionId='first-trusted-device-ceremony'` and `deviceId='local-recovery-console'`; this is not a login session and no row is inserted into `auth_sessions`. The ceremony creates a normal time-boxed device enrollment through `createDeviceEnrollment` for device type `backoffice` only, inserts `first_trusted_device_ceremonies`, and audits metadata without the enrollment code. `consumeDeviceEnrollment` is modified so any enrollment referenced by this table is consumed only when `networkContext?.isLoopback === true`; absent/remote network context fails closed. Successful consumption marks the ceremony `consumed` and records `consumed_device_id` in the same transaction. The first trusted device does not restore or receive backed-up plaintext secrets: device secret/session/credentials are newly provisioned by existing identity flows. Remote re-enrollment, manual database editing, and reuse of ordinary non-ceremony enrollment for disaster first trust are rejected for this path. Continuity security release requires the device-trust review evidence from the baseline, which forces review/revocation decisions for other devices before release.

Continuity route policy exact minimum:
- no active incarnation: allow normal routes;
- active `fail_closed`: block sensitive admin operations including auth user/role/permission/device/config/policy mutations, audit export, backup/restore mutations, approval decisions, migration/maintenance routes, and arbitrary export; owner-local continuity status/evidence submission/marker release operations are the only backup-domain exceptions and still require their normal owner authorization plus evidence;
- active counter-sales mode: allow `POST /api/sales` and necessary sale bootstrap reads only after operator smoke-test evidence and `restore_gate` release; sale writes must carry correlation/incident marker where domain support exists; if domain correlation is not implemented yet, router policy still blocks sales and reports `continuity_correlation_not_implemented` rather than allowing unmarked writes;
- full freeze: block all mutating routes except owner local continuity evidence/release operations;
- narrow continuity-scoped forensic export/approval reconciliation lane is represented by policy input `incidentId`; until actual forensic export implementation exists, requests fail closed with `continuity_lane_not_implemented` rather than bypassing general export/approval blocks;
- activation marker release remains hard-fail in this substrate.

- [ ] **Step 1: Write failing security posture tests**

Seed users/devices/sessions/enrollments/throttle/approvals. Apply baseline and assert counts/evidence rows. Negative cases: non-owner denied; unknown device decision rejected; missing decision for any active device rejected; comparator absent forces credential rotation; throttle rows preserved before reapply; no enrollment/approval rows deleted.

- [ ] **Step 2: Write failing continuity router tests**

Use HTTP integration fixture. Manually seed/prepare an incarnation. Assert sensitive routes return 423 or 403 with safe code `continuity_mode_active`; sale is blocked while smoke evidence absent; sale remains blocked if correlation unsupported; full freeze blocks mutations; owner can read continuity status; release without evidence fails; activation release still fails. Assert audit denial has no secret/body payload.

- [ ] **Step 3: Write failing first trusted device ceremony tests**

In `tests/backup-first-trusted-device.test.ts`, seed an owner, location, active restore incarnation, and existing devices. Required cases:
1. owner can create ceremony with witness/local assertions and receives one time-boxed enrollment code;
2. cashier/admin non-owner is denied;
3. missing witness, short local assertion, or `operatorAttended` not literal true is rejected before any enrollment row is written;
4. ceremony consumption succeeds with loopback network context, creates a new device secret hash, marks ceremony consumed, and plaintext secret is never written to `auth_devices`, ceremony rows, audit JSON, or backup artifacts;
5. ceremony consumption with absent or non-loopback network context fails closed;
6. ordinary `owner_remote` enrollment type is not used by this ceremony; only `backoffice` is created;
7. security continuity release remains blocked until device trust review evidence records retain/revoke decisions for other devices.

- [ ] **Step 4: Run fail, implement, pass**

Implement security posture transactionally: all state mutations + evidence rows + audit commit or rollback together. Implement continuity evaluator as pure/read-only function; integrate router after authentication/CSRF and before permission/handler execution. Do not weaken existing permission checks. Implement `createFirstTrustedDeviceReenrollment` as a transactional wrapper around `createDeviceEnrollment`; modify `consumeDeviceEnrollment` with the ceremony loopback guard and same-transaction ceremony consumption update exactly as specified above.

- [ ] **Step 5: Tighten continuity release**

Modify `releaseContinuityMarker`/new `releaseContinuityGate` so non-activation release requires matching completed evidence (`operator_smoke_test`, security baseline kinds, or replay reconciliation evidence depending marker). Activation remains `activation_not_implemented`.

- [ ] **Step 6: Verification and commit**

Run focused tests then `npm run verify`.

```bash
git add src/backup/security-posture.ts src/backup/continuity-mode.ts src/backup/first-trusted-device.ts src/server/router.ts src/backup/service.ts src/server/http.ts src/identity/device-service.ts tests/backup-security-posture.test.ts tests/backup-continuity-mode.test.ts tests/backup-first-trusted-device.test.ts
git commit -m "feat: enforce restore continuity substrate"
```

**Gate-stop:** stop if sale continuity correlation cannot be represented honestly. The correct outcome is blocking sales, not allowing unmarked writes. Stop if activation/start-control is requested; it is outside scope.

**Definition of done:** BR-G6 primitives preserve evidence and enforce conservative security state, BR-G8 route policy blocks sensitive/unmarked operations during continuity, BR-G13B first trusted device re-enrollment is owner-only/local/witnessed/reprovisioned and fails closed remotely, owner release requires evidence, activation remains fail-closed, and integration tests cover both positive and negative enforcement.

---

### Task 11: Integration hardening, evidence matrix, final verification

**Files:**
- Modify: tests/docs evidence only as needed within implementation lane; no production activation files.
- Test: `tests/backup-substrate-integration.test.ts`

**Interfaces:**
- Consumes every earlier interface.
- Produces final integration evidence; no new operational capability.

- [ ] **Step 1: Write failing end-to-end substrate test**

Single integration scenario:
1. open durable file DB with process lock;
2. register recovery/signing public keys;
3. enable scheduler;
4. run due scheduler tick as service actor;
5. verify authenticity through catalog;
6. replicate encrypted package to two approved USB destinations;
7. evaluate staleness fresh;
8. run protected restore drill;
9. prepare restore incarnation and prove continuity-sensitive mutation blocked;
10. prove attachment interface remains `interface_only_not_copied` and not production evidence coverage.

- [ ] **Step 2: Negative integration tests**

At minimum: process lock blocks second writer; catalog tamper blocks restore preparation; copied payload tamper fails copy verification; scheduler fails closed with missing key; continuity activation remains unimplemented; plaintext export route is 404/not implemented; remote restore route is 404/not implemented.

- [ ] **Step 3: Run fail, implement missing integration glue, pass**

Only integration glue/bugfixes are allowed here. If a missing behavior expands scope into production activation or attachment byte copying, stop and record out-of-scope blocker instead.

- [ ] **Step 4: Full verification**

Run exactly:

```bash
npm run verify
node --test tests/backup-substrate-integration.test.ts
git diff --check
```

Expected: all PASS; no whitespace errors.

- [ ] **Step 5: Commit**

```bash
git add tests/backup-substrate-integration.test.ts <only integration files actually changed>
git commit -m "test: prove backup substrate integration"
```

**Gate-stop:** final implementation review must stop before any claim of production readiness. The correct final status is “substrate implemented and rehearsed; production activation still requires separate operational activation lane, owner-controlled maintenance window, runbooks, start-control/quarantine, media procurement, and drill evidence.”

**Definition of done:** all substrate interfaces interoperate, fail-closed boundaries are proven end-to-end, no secret leakage is detected in audit/error/test output, and final verification is green.

## 6. Negative-test matrix required across the plan

| Area | Required negative cases |
|---|---|
| schema | invalid enum/check, immutable evidence update/delete, migration partial failure, default disabled/unapproved |
| durability | competing process lock, child crash mid-transaction, corrupt lock DB, busy timeout, invalid close/reopen, sidecar confusion |
| capability | cashier/admin missing key, service restore/export/plaintext copy, remote restore owner attempt, unknown service id |
| encryption | wrong key, ciphertext/header/tag tamper, truncation, reused-key comparison, plaintext canary leakage, private-key rejection |
| signing/catalog | wrong signing key, retired key, manifest mutation, catalog rollback, malformed JSONL, conflicting anchor, missing anchor |
| artifact interface | malformed blob metadata, hash ordering instability, missing bytes not coverage, copied/verified claim rejected |
| scheduler/staleness | disabled default, interval below 15, missing keys/catalog, duplicate missed events, clock rollback, wrong disaster-RPO source |
| copy/rotation | unapproved destination, plaintext copy attempt, network path, symlink escape, hash mismatch, custody chain break, dry-run deletion, investigation hold |
| drill | wrong owner key, encrypted-valid but SQLite-corrupt payload, schema/app/install mismatch, scratch escape, interface-only artifact false pass |
| security/continuity | non-owner release, missing device decision, throttle evidence deletion, unmarked sale, sensitive admin mutation, full freeze, activation release |

## 7. Explicit non-goals for this substrate plan

1. Production database replacement/activation/decommission.
2. Non-mutating/no-seed startup quarantine mode implementation (required later before production activation).
3. Remote restore or any remote backup mutation.
4. Arbitrary backup byte export off-device.
5. Cloud/rclone/offsite provider transport, provider token custody, or NAS/PC network copy implementation.
6. Automatic replay, merge, retry suppression implementation beyond continuity blocking evidence.
7. Attachment byte copying/restoring/retention purge integration.
8. OS service/Task Scheduler installation or always-on daemon activation.
9. Unattended OS-protected signing-private-key storage/unlock; this substrate fails closed without an injected signer and leaves that custody mechanism to the activation lane.
10. UI production operator workflow beyond metadata/status needed for substrate tests.
11. X-AF-G6 anti-fraud continuity application/approver implementation, X-RR-G13 refund attachment object activation/retention implementation, and BR-NG1 Ketoko archive/decommission execution; these adopted owner decisions remain cross-lane consumers of this substrate, not runtime scope here.
12. Production readiness/pilot-readiness claims.

## 8. Integration checklist for the implementation lane

Before handoff to any later activation lane, the implementer must produce evidence for every item:

- [ ] Lane-local migration is additive, transactional, renumbered/locked by orchestrator, and no integrated migration was edited.
- [ ] `npm run verify` and focused integration tests are green on the pinned runtime/platform.
- [ ] WAL + `synchronous=FULL` readback evidence exists.
- [ ] Real child-process lock test evidence exists.
- [ ] Kill/crash rehearsal proves committed/uncommitted transaction boundary and clean reacquisition.
- [ ] Shutdown closes handles deterministically; sidecar/lock files are excluded from artifacts.
- [ ] Service actors are non-login principals and audit attribution is exact.
- [ ] `backup.retention_hold` exists; `backup.export` remains reserved/unimplemented; remote restore is absent.
- [ ] Random DEK per backup is wrapped to owner RSA public key; host stores no decrypt-capable private key.
- [ ] Recovery-key registration records at least two separated non-secret custody attestations; rotation/loss/compromise runbook exists; rotation is atomic and old public keys remain verifiable.
- [ ] Wrong-key/tamper/truncation tests fail closed.
- [ ] Ed25519 signing key is separate from recovery key; signature verification precedes decrypt/open/restore selection.
- [ ] Catalog configuration is owner-approved/write-protected/separated; unconfigured or unapproved catalog paths fail closed.
- [ ] Catalog anchors are append-only, signed, fsynced, verified, and rollback/tamper negative cases fail.
- [ ] Manifest format v2 states artifact coverage honestly; attachment interface-only is not byte coverage.
- [ ] Scheduler default disabled; interval floor 15 minutes/default 60; no plaintext fallback; no daemon installed.
- [ ] Staleness alerts occur on first missed automated interval and daily-copy target plus grace; disaster RPO uses actual disaster copy.
- [ ] Copy destinations are inactive/unapproved by default; scheduler writes only encrypted package artifacts to owner-approved destinations.
- [ ] Rotation/custody chain is verifiable; retention is time-coverage based; dry-run default; investigation hold and retained-manifest references block deletion.
- [ ] Production media floor evaluator returns exact blocking reasons unless internal disk + two dedicated USB rotation destinations + one offline/write-protected/versioned or offsite encrypted copy exist.
- [ ] Restore drill is non-production/scratch-only, checks authenticity before decrypt, verifies integrity/FK/semantics, and rejects tamper cases.
- [ ] Restore preparation remains impossible for failed authenticity, installation mismatch, missing drill, or schema/app incompatibility.
- [ ] Security baseline force re-login/invalidation/throttle-preservation/device-review/credential-rotation decisions are evidence-backed.
- [ ] Continuity mode blocks sensitive admin and unmarked sales; activation release remains unimplemented.
- [ ] First trusted device ceremony is owner-only, operator-attended, witnessed, loopback-enforced, audited without secrets, and followed by review/revocation evidence for other devices.
- [ ] No plaintext backup leaves local protected working storage.
- [ ] No secret/private key/DEK/provider token appears in database, manifest, audit, logs, errors, CLI args, or test output.
- [ ] Final report states explicitly: **not production activated, not production-ready, operational activation still blocked pending separate activation lane and owner-controlled evidence.**
