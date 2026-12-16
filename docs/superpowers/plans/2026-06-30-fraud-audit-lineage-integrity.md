# Fraud Audit-Lineage Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close adversarial OPEN-2 and OPEN-3 by hard-binding active fraud policy activation and finding reviews to valid audit lineage while preserving legitimate historical rows.

**Architecture:** Add a v25 SQLite migration that rebuilds the two fraud lineage tables with mandatory audit linkage and trigger validation. Harden `readActiveFraudPolicy` as a second runtime boundary: validate the active version, audit event, exact target binding, actor binding, and payload hash; write a deduplicated security audit alert and fail closed when lineage is absent or inconsistent.

**Tech Stack:** TypeScript, node:sqlite, node:test.

## Global Constraints

- TDD red-green-refactor; implementation stays serial in this lane.
- Existing legitimate service-written reviews must migrate unchanged.
- Invalid historical lineage must not be laundered into valid lineage.
- Commit deliverable locally; never push.

---

### Task 1: Failing adversarial and schema regression tests

**Files:**
- Modify: `tests/adversarial-round15-final.test.ts`
- Modify: `tests/anti-fraud-schema.test.ts`
- Modify: `tests/anti-fraud-policy-review.test.ts`
- Create or modify focused migration coverage in `tests/anti-fraud-schema.test.ts`

**Interfaces:**
- Consumes: `applyMigrations`, `readActiveFraudPolicy`, `addFraudFindingReview`, `writeAuditEvent`.
- Produces: executable red specifications for schema v25, policy lineage fail-closed alerts, review audit binding, and valid legacy-row preservation.

- [ ] Change ADV-FRAUD-04 expectation: direct SQL repointing with NULL/inconsistent activation lineage must not make `readActiveFraudPolicy` return version 99; it must throw lineage failure and emit one deduplicated security alert.
- [ ] Change ADV-FRAUD-06 expectation: direct SQL mass insert with NULL audit IDs must be rejected.
- [ ] Add schema tests: `fraud_finding_reviews.audit_event_id` is NOT NULL in final schema; insert rejects missing audit, wrong action/object, wrong reviewer, wrong session/device, and mismatched disposition.
- [ ] Add migration tests: a v24 review with valid audit linkage is preserved byte-for-byte in semantic fields after v25; NULL or invalid historical rows fail migration closed rather than being laundered.
- [ ] Run focused tests and confirm RED.

### Task 2: v25 schema migration

**Files:**
- Create: `src/db/fraud-audit-lineage-migration.ts`
- Modify: `src/db/schema.ts`
- Modify: `tests/anti-fraud-schema.test.ts`
- Modify: `docs/architecture.md`

**Interfaces:**
- Produces: `applyFraudAuditLineageMigration(db: DatabaseSync): void`, `FRAUD_AUDIT_LINEAGE_SCHEMA_VERSION = 25`.

- [ ] Implement v25 table rebuild for `fraud_policy_active` with `activation_audit_id INTEGER NOT NULL REFERENCES audit_events(id)`.
- [ ] Implement v25 table rebuild for `fraud_finding_reviews` with `audit_event_id INTEGER NOT NULL REFERENCES audit_events(id)`.
- [ ] Add insert/update triggers validating audit action, outcome, object type/id, actor/session/device identity, exact policy version target, and exact/mapped review disposition.
- [ ] Preserve valid existing rows; let constraint violations abort migration fail-closed.
- [ ] Update `SCHEMA_VERSION` to 25, migration chain, schema tests, and architecture schema documentation.
- [ ] Run schema tests green.

### Task 3: runtime policy lineage validation and alert

**Files:**
- Modify: `src/fraud/policy-service.ts`
- Modify: `tests/adversarial-round15-final.test.ts`
- Modify: `tests/anti-fraud-policy-review.test.ts`

**Interfaces:**
- Produces: lineage-validating `readActiveFraudPolicy(db)` with the existing return type.
- Alert action: `security.fraud_policy_lineage_violation`.

- [ ] Query active pointer, policy version, and activation audit together.
- [ ] Validate audit id equality, action/outcome/object, actor binding, exact after-payload target/version, payload hash, canonical rules hash, and active status.
- [ ] On invalid lineage, write at most one security audit alert per distinct corrupted state and throw a fail-closed lineage error.
- [ ] Run focused policy/adversarial tests green.

### Task 4: fixture updates, migration documentation, verification, review

**Files:**
- Modify affected tests that manually seed reviews or active policy rows.
- Create/modify migration analysis note in `docs/reviews/` or existing fraud/security documentation.
- Modify implementation files only if verification exposes defects.

- [ ] Update legitimate fixtures to write matching audit events before direct row inserts.
- [ ] Document migration analysis: service-written rows already carry audit ids and are preserved; NULL/mismatched rows are not legitimate under the audit-chain trust model and block migration for owner investigation.
- [ ] Run focused fraud tests, then `npm run verify`.
- [ ] Perform code-review-and-quality review, fix findings, and commit locally without pushing.

## EXECUTION STATE — schema facts + design (do not lose)

### Exact schema facts (verified from source)
- fraud_policy_versions: id PK, version UNIQUE, status IN(draft,preview,active,superseded,disabled), effective_at, author_user_id, reason, rules_json, rules_hash, owner_decision_ref, activation_audit_id NULL REFERENCES audit_events, created_at. Content-immutable trigger covers only content cols; **status+activation_audit_id mutable by design**. no_delete trigger.
- fraud_policy_active: id PK CHECK(id=1), policy_version_id NOT NULL REFERENCES fraud_policy_versions, activated_at, activated_by_user_id, activation_audit_id NULL REFERENCES audit_events. **NO triggers at all — the OPEN-2 hole.**
- fraud_finding_reviews: id PK, finding_id NOT NULL REFERENCES fraud_findings, previous_review_id NULL self-FK, disposition IN(acknowledged,investigating,explained,escalated), reason, reviewer_user_id NOT NULL, reviewer_session_id NULL, reviewer_device_id NULL, reviewed_at, audit_event_id NULL REFERENCES audit_events. no_update+no_delete triggers; **no INSERT validation — the OPEN-3 hole.**
- audit_events: id PK AUTOINCREMENT, occurred_at, actor_user_id, actor_session_id, actor_device_id, location_id, is_remote, action, object_type, object_id TEXT, outcome IN(success,denied,error), reason, before_json, after_json, payload_hash... immutable no-update/no-delete. Append-only (inserts unrestricted by design).
- activateFraudPolicyVersion writes audit action='fraud.policy.change', objectType='fraud_policy_version', objectId=String(target.id), after={activePolicyVersionId, policyVersion, ownerDecisionRef}; then versions.status='active'+activation_audit_id; then INSERT/UPDATE fraud_policy_active with same auditId.
- addFraudFindingReview writes audit action='fraud.review', objectType='fraud_finding', objectId=String(findingId), after={findingId, disposition(canonical input), previousReviewId, reasonLength}; input dispositions: canonical incl 'reviewed','false-positive'; stored mapped: reviewed→acknowledged, false-positive→explained.
- schema.ts: SCHEMA_VERSION=24; chain pattern `if (versionInTransaction < 25 && targetVersion >= 25) applyFraudLineageMigration(db);` then typeScriptMigrations loop, foreign_key_check, user_version, COMMIT. Whole chain in one tx.
- writeAuditEvent(db, event): actor may be null; handles nested tx. RESERVED_ACTIONS = audit.read/audit.export/security.clock_rollback_detected (writeAuditEvent rejects those for normal writes).

### DESIGN v25 (file: src/db/fraud-lineage-migration.ts, export applyFraudLineageMigration; bump SCHEMA_VERSION=25)
1. Trigger fraud_policy_active_lineage_insert + _update (BEFORE INSERT/UPDATE ON fraud_policy_active) WHEN NOT EXISTS(SELECT 1 FROM audit_events ae JOIN fraud_policy_versions v ON v.id=NEW.policy_version_id WHERE ae.id=NEW.activation_audit_id AND ae.action='fraud.policy.change' AND ae.object_type='fraud_policy_version' AND ae.object_id=CAST(NEW.policy_version_id AS TEXT) AND ae.outcome='success' AND ae.actor_user_id=NEW.activated_by_user_id AND v.activation_audit_id=NEW.activation_audit_id AND v.status='active' AND json_extract(ae.after_json,'$.activePolicyVersionId')=NEW.policy_version_id) → RAISE(ABORT,'fraud policy activation requires audited lineage').
2. Rebuild fraud_finding_reviews: create v25 table identical except audit_event_id INTEGER **NOT NULL** REFERENCES audit_events(id); copy rows WHERE audit_event_id IS NOT NULL AND EXISTS(matching audit_events: action='fraud.review', object_type='fraud_finding', object_id=CAST(finding_id AS TEXT), outcome='success', actor_user_id=reviewer_user_id); invalid rows (NULL or non-matching) copied to fraud_finding_reviews_quarantine (same cols + quarantine_reason TEXT, no FK enforcement pressure) — never deleted. DROP old, rename, recreate index fraud_finding_reviews_finding_idx + no_update/no_delete triggers. Rationale: review-service always wrote audit ids, so NULL/orphan rows are definitionally non-legitimate direct-SQL inserts; preserving them as evidence in quarantine while excluding from the live disposition chain. DOCUMENTED migration decision.
3. Trigger fraud_finding_reviews_lineage_insert BEFORE INSERT WHEN NOT EXISTS(SELECT 1 FROM audit_events ae WHERE ae.id=NEW.audit_event_id AND ae.action='fraud.review' AND ae.object_type='fraud_finding' AND ae.object_id=CAST(NEW.finding_id AS TEXT) AND ae.outcome='success' AND ae.actor_user_id=NEW.reviewer_user_id AND ae.actor_session_id IS NEW.reviewer_session_id AND ae.actor_device_id IS NEW.reviewer_device_id AND (json_extract(ae.after_json,'$.disposition')=NEW.disposition OR (json_extract(ae.after_json,'$.disposition')='reviewed' AND NEW.disposition='acknowledged') OR (json_extract(ae.after_json,'$.disposition')='false-positive' AND NEW.disposition='explained')) AND json_extract(ae.after_json,'$.previousReviewId') IS NEW.previous_review_id) → RAISE(ABORT,'fraud review requires matching audited reviewer identity'). (SQLite IS = null-safe equality.)
4. fraud_policy_active existing rows: NOT destructively migrated; bad legacy pointer rows are handled by runtime fail-closed; owner re-activates through service (trigger validates new write). DOCUMENTED.

### DESIGN runtime (src/fraud/policy-service.ts readActiveFraudPolicy)
Validate: active.activation_audit_id NOT NULL AND = v.activation_audit_id AND v.status='active' AND audit exists with action/object_type/object_id/outcome success AND json after activePolicyVersionId=v.id AND policyVersion=v.version AND ae.actor_user_id=active.activated_by_user_id. On any violation: write alert audit event actor=null action='security.fraud_policy_lineage_violation' outcome='error' objectType='fraud_policy_version' objectId=String(v.id) after={kind, policyVersionId} — dedupe: only if no existing alert with same action+object_id; then THROW 'fraud policy lineage violation: fail closed'. Put shared check in helper validateActivePolicyLineage(db, row) inside policy-service.

### Remaining work steps
1. Write failing tests: tests/fraud-lineage-integrity.test.ts (trigger rejection of ghost review insert + ghost policy repoint; migration valid-row survival + quarantine; readActiveFraudPolicy fail-closed + alert + dedupe; service happy paths still green). Invert ADV-FRAUD-04/06 assertions in tests/adversarial-round15-final.test.ts to secure expectations.
2. Implement migration + schema wiring + policy-service validation.
3. Fix existing fixtures inserting NULL-audit reviews: tests/anti-fraud-schema.test.ts, tests/anti-fraud-policy-review.test.ts, tests/helpers/exact-money-pre-migration-fixture.ts (line ~148 inserts versions only), any others rg 'fraud_finding_reviews' / 'INSERT INTO fraud_policy_active'.
4. npm run verify green; fraud tests green; ratchet ok.
5. Document migration analysis in this file (done above) + commit. NO push.
