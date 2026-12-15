# Adversarial Review Round 15 Final — 2026-12

Lane: `x/adversarial-round15-final`
Base reviewed: `37e869eac4767f7e4a10d775910c79745b53ecbb` (`origin/main`)
Scope: verification-only; no production-code changes. Probe permanen ditambahkan di `tests/adversarial-round15-final.test.ts`.

## Final decision

**NO-GO for freeze / migration-window decision.**

**5 OPEN, 15 CLOSED** attack cases. The remaining opens are not static-review hypotheses: each has executable reproduction in the lane test file.

## Verification commands executed

```powershell
node --test tests/adversarial-round15-final.test.ts
# PASS 7/7

node --test --test-name-pattern "trigger-drop consistent forgery|byte-identical clone|trust-anchor|key substitution|public key" tests/exact-money-production-two-cli.test.ts
# PASS 3/3

node --test tests/query-param-strictness.test.ts tests/mutation-rate-limit.test.ts tests/attachment-api.test.ts tests/kasir-draft.test.ts tests/piutang-opname-draft.test.ts
# PASS 36/36

node --test --test-name-pattern "EM-10" tests/exact-money-em10-retirement.test.ts tests/exact-money-schema-boot-contract.test.ts
# PASS 15/15

node --test tests/http-api.test.ts tests/exact-money-api-contract.test.ts tests/exact-wire-contract.test.ts
# PASS 38/38

npm run verify
# PASS: tsc --noEmit; exact-money static guard; tests 1829/1829
```

## Result table

| ID | Attack | Verdict | Executable evidence / exact repro |
|---|---|---:|---|
| ADV-FRAUD-01 | Same-cashier amount splitting below per-event warning but above aggregate threshold | CLOSED | Three `-4000` variances by `dina` on days 13/21/29 produce AF-08 finding. `node --test tests/adversarial-round15-final.test.ts` |
| ADV-FRAUD-02 | Cross-user splitting below per-actor floors | **OPEN** | Same aggregate split across `dina-a`, `dina-b`, `dina-c` produces **zero** AF-08 findings because all aggregation keys include `actor_id`. Three colluding users moved `Rp12.000` aggregate without detection. |
| ADV-FRAUD-03 | Forge/delete policy version or content | CLOSED | `DELETE` and content `UPDATE` are blocked by immutable triggers; nonexistent service activation is rejected. The separate active-pointer bypass is OPEN-2. |
| ADV-FRAUD-04 | Forge active `policy_version_id` outside activation service | **OPEN** | Direct SQL inserts a valid version-99 policy and updates singleton `fraud_policy_active`; `readActiveFraudPolicy()` accepts it and no `fraud.policy.change` audit is created. Activation lineage is bypassed. |
| ADV-FRAUD-05 | Mass disposition through review service without adequate audit | CLOSED | Service review enforces actor capability, self-review conflict, CAS, and writes `auditEventId`; stale replay is rejected. |
| ADV-FRAUD-06 | Mass disposition by direct SQL | **OPEN** | Bulk `INSERT INTO fraud_finding_reviews` succeeds with `audit_event_id=NULL`, arbitrary `ghost-reviewer`, and no audit event. Findings are visibly dispositioned without evidence lineage. |
| ADV-STREAM-01 | Canonical streaming evidence row reordering/injection/truncation | CLOSED | `checksumExactMoneyRows` digest changes under row reordering, injected row, and mid-stream truncation; row count/canonical bytes also change. |
| ADV-EM10-01 | Double-start retirement/window on the same DB | CLOSED | A second `openDurableKasirDatabase` on the locked file fails `database_process_locked`. |
| ADV-EM10-02 | Operator undo / unauthorized destructive EM-10 execution | CLOSED | Focused EM-10 tests prove owner/P5 evidence requirements, immutable report binding, marker/evidence mismatch rejection, writer-exclusion revalidation, and no bootable dormant retirement schema. |
| ADV-EM10-03 | Destructive EM-10 without bound pre-window drill/backup evidence | CLOSED | `EM-10 refuses destructive execution without a cryptographically bound drill evidence bundle` plus blocked/stale/tampered/wrong-binding cases all pass. |
| ADV-BACKUP-01 | Bypass dry-run via truthy string or malformed executable plan | CLOSED | `execute: 'yes'` behaves as dry-run and deletes nothing; `dryRun:false` forged plan is rejected. |
| ADV-BACKUP-02 | Restore-package byte tampering | CLOSED | One appended package byte makes `verifyProtectedBackupAuthenticity` return `fail`. |
| ADV-BACKUP-03 | Verify→prune race against successor package | **OPEN** | Probe verifies successor, appends corruption after verification but before prune, and stale package-consistency cache still retires predecessor (`retiredCount=1`). Post-check verifies only the corrupted successor remains. TOCTOU gap in `executeBackupRetentionRotation`. |
| ADV-DRAFT-01 | Cross-user draft restore / scope confusion after session shift | CLOSED | Payload copied to user-B key is rejected and removed; same user with changed cash-session scope does not restore. |
| ADV-DRAFT-02 | Direct localStorage confidentiality/integrity isolation | **OPEN** | `storage.getItem(cartDraftStorageKey(userA))` exposes victim draft bytes including `draft-victim-key`; `removeItem` deletes it. Scope validation blocks foreign restore, but raw same-origin storage is not encrypted or ACL-isolated. |
| ADV-REG-01 | Round-13/14 clone-replay and trigger-drop consistent forgery | CLOSED | Focused packaged-CLI tests pass: byte-identical clone rejected; audit-anchor/artifact trigger-drop forgery rejected. |
| ADV-REG-02 | Trust-anchor key substitution regression | CLOSED | `packaged migration CLI rejects trust-anchor key substitution even when the attacker re-signs the anchor` passes at final HEAD. |
| ADV-REG-03 | Sale-input/query-param strictness including nested/duplicate/encoding attempts | CLOSED | Focused HTTP/API/wire/query tests pass: duplicate JSON/query keys, unknown nested fields, malformed exact values, transport/content-type confusion, and frozen wire matrix all fail closed. |
| ADV-RATE-01 | Header-IP spoofing | CLOSED | Mutation/attachment limiters key authenticated actor and business target, not forwarded headers. Focused rate-limit/attachment tests pass. |
| ADV-RATE-02 | User switching to bypass mutation/attachment limit | CLOSED (bounded) | Two users on one invoice hit the shared per-target 30/minute ceiling before either reaches the full per-user financial ceiling; attachment target keys also feed the shared target limiter. This closes the prior unbounded switching OPEN; aggregate target throughput remains intentionally bounded at 30/minute. |

## Open findings

### OPEN-1 — AF-08 aggregation is actor-keyed, so cross-user collusion evades stealth aggregation

- File: `src/fraud/aggregation-rules.ts`
- Exact mechanism: every aggregation grouping embeds actor identity (`cashier_id`, `sale_actor_id`, `actor_id`, or `actor_user_id`). Splitting one pattern across multiple authorized users prevents any actor bucket from reaching event/day floors.
- Repro: `ADV-FRAUD-01/02` inserts three sub-warning `-4000` cash variances across three users and gets no AF-08 finding.
- Impact: colluding staff can exceed the signed cumulative threshold while bypassing the stealth detector.
- Suggested fix: add a location/sign/time-bucket correlation finding that deliberately does not include actor in the key, while retaining actor attribution as evidence metadata.

### OPEN-2 — `fraud_policy_active` can be repointed outside the audited activation service

- Files: `src/db/fraud-migration.ts`, `src/fraud/policy-service.ts`, `src/fraud/scanner.ts`
- Exact mechanism: content rows are immutable, but the singleton active pointer is mutable and no trigger requires a matching `fraud.policy.change` audit or activation event.
- Repro: `ADV-FRAUD-03/04` inserts a valid hashed policy version, directly updates `fraud_policy_active`, and `readActiveFraudPolicy()` accepts version 99 with zero lineage audit.
- Impact: attacker with DB write can change enforcement policy without owner decision linkage or activation audit.
- Suggested fix: require `activation_audit_id NOT NULL`, trigger-validate it against `audit_events.action='fraud.policy.change'`, and bind it to the exact policy version.

### OPEN-3 — Finding reviews can be mass-inserted with no audit linkage

- File: `src/db/fraud-migration.ts` / `src/fraud/review-service.ts`
- Exact mechanism: `audit_event_id` is nullable and no trigger requires a real `fraud.review` audit event or matches reviewer identity.
- Repro: `ADV-FRAUD-05/06` inserts three `explained` reviews with `audit_event_id=NULL` and `ghost-reviewer`; no corresponding audit exists.
- Impact: findings can be silently explained away by direct DB manipulation and still appear reviewed.
- Suggested fix: make review `audit_event_id` mandatory and trigger-bind it to a `fraud.review` audit whose actor/object match the review.

### OPEN-4 — Backup retention verify→prune TOCTOU can delete the last intact predecessor

- File: `src/backup/retention-policy.ts`
- Exact mechanism: `evaluateBackupPackageRetention` caches package byte consistency for the whole safety pass. `executeBackupRetentionRotation` verifies the successor, verifies/evaluates the candidate, then reuses stale consistency state before deletion.
- Repro: `ADV-BACKUP-01/02/03` wraps `verifyBackup`, corrupts successor bytes after its pass result returns, then execution still retires the older package (`retiredCount=1`).
- Impact: a concurrent package modification in the narrow verify→delete window can leave no known-good successor while deleting the predecessor.
- Suggested fix: re-hash successor package members immediately before each delete inside the write epoch, or acquire a package-level mutation lock spanning verification through deletion.

### OPEN-5 — POS drafts are confidential/mutable raw localStorage, not protected per user

- File: `src/client/screens/kasir-draft.ts` and related draft modules
- Exact mechanism: user/device/location/session scoping is encoded in the key and embedded scope, but values are plain JSON and localStorage has no per-user ACL.
- Repro: `ADV-DRAFT-01/02` reads `draft-victim-key` from user A's raw value and deletes the key. Foreign restore is correctly rejected, but raw confidentiality and deletion resistance are absent.
- Impact: same-origin code or anyone with access to the browser profile can read/delete another POS user's draft metadata. Do not store sensitive draft content in plaintext localStorage if this threat is in scope.
- Suggested fix: encrypt/sign drafts with a session/device-bound key or store only an opaque draft id client-side with server-side isolation.

## Regression status at final HEAD

- Clone replay: CLOSED.
- Trigger-drop consistent forgery: CLOSED.
- Trust-anchor key substitution: CLOSED.
- Sale/query strict-input matrix: CLOSED.
- EM-10 authorization/evidence/immutability and process-lock boundaries: CLOSED.
- Backup tamper detection and dry-run semantics: CLOSED.
- Rate-limit header spoofing and unbounded user switching: CLOSED.

## Recommendation

Do **not** enter the freeze window until OPEN-1 through OPEN-5 are dispositioned:

1. fix or explicitly accept the AF-08 collusion blind spot,
2. hard-bind active fraud policy pointer and reviews to audit lineage,
3. close retention's verify→prune TOCTOU,
4. decide whether draft plaintext confidentiality is an accepted same-origin limitation or encrypt/server-side store drafts.

The direct-SQL findings are especially relevant because this codebase otherwise treats database triggers and immutable evidence as part of the security boundary.
