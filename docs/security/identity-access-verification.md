# Identity access security verification

Factual record of the security regression matrix for the identity-access module.
Each item maps to exact test names. Status is either `already-covered` (test existed
before this verification pass) or `added-test` (written in this pass). Where the
implementation was already correct, an added test is regression coverage only; no
implementation change was required for any item.

Verification baseline: `npm run verify` — 516 tests, 516 pass, 0 fail
(514 pre-existing + 2 added in this pass), typecheck clean.

## 17-item matrix

| # | Item | Status | Exact test names | File |
|---|------|--------|------------------|------|
| 1 | unauthenticated operational endpoint → 401 | already-covered | `unauthenticated operational endpoints are denied before handler execution`; `route table is explicit complete and unauthenticated handlers are denied before execution` | tests/identity-http-auth.test.ts |
| 2 | valid session without permission → 403 | already-covered | `cashier without capability receives forbidden and denial is audited server-side` | tests/identity-http-auth.test.ts |
| 3 | expired/revoked/disabled user/device → denied | already-covered | `expired sessions are denied and audited without extending the session` (tests/identity-http-auth.test.ts); `absolute or idle expiry fails generically and does not extend session state`; `wrong device binding disabled user and revoked device fail without extending idle` (tests/identity-sessions.test.ts); `disabled suspended or missing users are denied before override or role resolution` (tests/identity-permissions.test.ts) | multiple |
| 4 | CSRF missing/wrong → 403 | already-covered | `login uses server-derived device and remote context sets httponly cookies and mutations require csrf` (tests/identity-http-auth.test.ts); `csrf denial audits share the authenticated denial cap for the same actor and permission` (tests/http-api.test.ts) | multiple |
| 5 | token not plaintext in database/log/audit | already-covered | Database + audit storage: `password login creates opaque hashed session bound to device and resolve returns actor context` — asserts `token_hash` equals `sha256(token)` and never contains the plaintext (tests/identity-sessions.test.ts); `approval consume audit never persists an active code embedded in correlation or idempotency values`; `approval consume audit persists no code-derived material and brute-force recovery is impossible by absence` (tests/identity-approvals.test.ts). Logs: no test is needed or possible — the server has no request/application logging at all; the only `console.log` in `src/server` + `src/identity` is the startup listen line in src/server/index.ts, which carries no request or credential material | multiple |
| 6 | password/PIN not plaintext in database/log/audit | already-covered | `password verifier is exact versioned salted scrypt format and never stores plaintext`; `pin verifier uses the same versioned format rejects wrong pin and never stores plaintext` (tests/identity-credentials.test.ts); `every sensitive key family redacts recursively case-insensitively and no plaintext reaches row` (tests/identity-audit.test.ts) | multiple |
| 7 | username enumeration: login response consistent | already-covered | `login failure responses are uniform and five failures lock even the correct password` (tests/identity-http-auth.test.ts); `unknown inactive and verifier-missing users retain generic login failures after valid device resolution`; `password credential failures use one generic error throttle then lock correct password`; `process-local dummy login verifiers are valid random scrypt material without plaintext credentials` (tests/identity-sessions.test.ts); `lockout error is generic and helpers never need to query auth_users` (tests/identity-credentials.test.ts) | multiple |
| 8 | lockout works; reset/unlock audited | already-covered | `default fifth failure locks and failures during an active lock do not extend it`; `clearLoginFailures resets the row permits login and restarts progression` (tests/identity-credentials.test.ts); `unlock clears only the target user login throttle and does not revoke a live session` — asserts a committed `auth.user.unlock` audit row with outcome `success` (tests/identity-admin-api.test.ts) | multiple |
| 9 | approval wrong attempts lock/audit | already-covered | `wrong attempts count atomically and lock at exactly 5 even for the correct code`; `wrong-attempt increments commit independently even though validation throws`; `validate denial paths write exactly one denied audit with the probing reason` (tests/identity-approvals.test.ts) | tests/identity-approvals.test.ts |
| 10 | approval payload changed → invalid | already-covered | `changed payload, expired approval, and wrong code are rejected`; `canonicalPayloadHash is key-order insensitive and changes on any mutation` (tests/identity-approvals.test.ts); `changed cart invalidates approval and failed sale leaves approval unconsumed`; `list price change after approval invalidates consume and leaves approval approved` (tests/approval-sale-integration.test.ts) | multiple |
| 11 | concurrent approval consume exactly once | added-test | `two actors passing preflight before either consumes produce exactly one consume in both orderings` — both actors complete preflight before either consume begins, across both preflight orderings (each actor wins in turn, because the later preflight overwrites the single-slot persisted validation marker) and both consume orderings; the test pins the exact loser failure mode per ordering (`approval consumption validation missing` when the loser consumes first, `approval already consumed` when it consumes after the winner), exactly one denial audit attributed to the losing actor, and the persisted `consumed_by` winner (tests/identity-approvals.test.ts). Pre-existing partial coverage: `one preflight cannot consume twice even when the first consume used the valid proof`; `approval decision issues one-time code and consume is atomic exactly once` | tests/identity-approvals.test.ts |
| 12 | audit write failure fails the sensitive action | already-covered | `audit write failure rolls back the approval state change atomically` (tests/identity-approvals.test.ts); `audit write failure rolls back the entire recovery mutation` (tests/identity-recovery.test.ts); `audit insert failure aborts device creation and enrollment consumption atomically`; `revokeDevice audit failure aborts device and session revocation atomically` (tests/identity-devices.test.ts) | multiple |
| 13 | route registry typo/orphan/uncovered fails test | already-covered | `registry validation rejects typo duplicate orphan missing route permission and invalid dynamic metadata`; `permission registry contains the exact keys route registries and metadata required by the plan` (tests/identity-permissions.test.ts); `permission and public registries explicitly classify every route exactly once` (tests/permission-coverage.test.ts) | multiple |
| 14 | cashier cannot administer permission/device/audit | already-covered | `admin route table is registered and cashier is forbidden from every administration route` (tests/identity-admin-api.test.ts) | tests/identity-admin-api.test.ts |
| 15 | admin without `remote.admin` gets no remote full admin context | already-covered | `remote-restricted capabilities require normal permission and remote.admin on remote sessions` (tests/identity-permissions.test.ts) | tests/identity-permissions.test.ts |
| 16 | `/api/bootstrap` leaks no HPP/cost or admin metadata without key visibility | added-test | `bootstrap payload deep scan leaks no cost data or administrative metadata` — seeds movement cost rows (unit cost 8000) and asserts they exist in the database, populates the optional collections (a transfer row and an open drawer session, asserted non-empty in the owner payload so the scan is non-vacuous), then deep-scans the entire serialized payload of BOTH a user without `inventory.cost.read` and the owner for cost/HPP keys and the seeded cost values, and scans both payloads for credential/token material keys (matched case- and separator-insensitively so snake_case, camelCase, and bare forms are covered) and administrative collections (tests/http-api.test.ts). Note the scan covers the payload shape `handleOperationalBootstrap` can actually emit: locations, items, paymentChannels, accessibleLocationIds, stock, transfers, banks, openDrawerSessions. Pre-existing partial coverage: `bootstrap filters embedded operational collections by exact visibility`; `movement cost fields require inventory.cost.read in movement and stock-card responses` | tests/http-api.test.ts |
| 17 | clock rollback → `security.clock_rollback_detected` without rewriting old audit | already-covered | `clock rollback detection precedes business event atomically without rewriting rows`; `clock rollback detection and business event roll back together when business insertion fails` (tests/identity-audit.test.ts) | tests/identity-audit.test.ts |

## Added-test implementation findings

Both added tests passed against the existing implementation on first run. They are
regression coverage; no implementation bug was exposed and no implementation code
was changed in this pass.

- Item 11 note on race honesty: the DB layer is `node:sqlite` `DatabaseSync`, fully
  synchronous inside one process, so no in-process test can produce a genuine
  concurrent race. The added test exercises the strongest honest interleaving: both
  actors complete preflight validation (each holding a valid persisted proof) before
  either consume begins, across both preflight orderings and both consume orderings.
  The deciding in-process mechanism is the serialized marker pre-check inside
  `evaluateConsumption` plus the single-slot marker overwrite semantics (the later
  preflight replaces the earlier proof, so the last preflighter always wins); the
  conditional
  `UPDATE approvals SET status='consumed' ... WHERE id=? AND status='approved' AND consumed_at IS NULL AND consume_idempotency_key=?`
  in `consumeApproval` (src/identity/approvals.ts) is atomic per statement and
  serves as the final defense-in-depth gate. Because evaluation and update commit
  inside one synchronous transaction, no in-process interleaving can pass the
  pre-check and then lose the update — the conditional UPDATE only becomes the
  deciding mechanism under multi-process deployment, which no test can cover here
  (see owner-ambiguity notes). Exactly one consume succeeds in every ordering; the
  loser is denied with the exact per-ordering reason, audited exactly once under
  the losing actor, and exactly one `approval.consumed` audit transition exists.

## Performance smoke

Measured on this machine (one-off measurement script, not committed; node:sqlite
exposes no per-statement counting hook, so latency plus code inspection is the
substitute evidence):

- scrypt `hashPassword`: 108.3, 110.1, 105.5, 102.5, 103.9 ms per operation (5 ops)
- scrypt `verifyPassword`: 106.0, 109.0, 106.6, 102.4, 106.5 ms per operation (5 ops)
- This ~100 ms cost is the dominant and intended brute-force cost of a login or
  password reauthentication; it applies equally to unknown-user dummy verifiers, so
  it is also the enumeration countermeasure cost.
- `requireCapability` (including session validation join, effective access
  resolution, and location scope check): 200 calls in 49.7 ms → ~0.25 ms per call
  after warmup.

Permission resolution per request performs a constant number of indexed queries per
capability check (session validation single join query; user override lookup; role
template lookup; location scope lookup). There is no per-row loop and no N+1 shape.
There is no cross-request permission cache, so there is no staleness surface:
permission and role changes bump `auth_version` and invalidate live sessions
(covered by `permission override and role assignment changes bump target auth
version and invalidate existing sessions`, tests/identity-admin-api.test.ts).
Bootstrap-style endpoints issue a bounded number of capability checks per request:
`handleOperationalBootstrap` checks stock, transfer, and drawer visibility per
candidate location, so the cost grows linearly with the number of master locations
(a small constant in this product, typically single digits), not with row counts.
At ~0.25 ms per check this is negligible against the ~100 ms scrypt cost of the
login that precedes it.

## Offline confirmation

Tests run offline. The only network surface in tests is loopback: HTTP fixtures
listen on `127.0.0.1` with ephemeral ports (tests/http-api.test.ts,
tests/identity-http-auth.test.ts, tests/identity-admin-api.test.ts). No test
references any external host; `http://` strings in sources are URL-parsing base
values only, not fetch targets.

## Owner-ambiguity notes

- Item 11: genuine multi-connection concurrency cannot be exercised from inside one
  synchronous process. If the store ever runs multiple processes against one
  database file, the exactly-once property still rests on the same atomic
  conditional UPDATE and SQLite file locking, but that deployment shape is not
  covered by any test. Whether multi-process deployment is in scope is an owner
  decision.
- Item 16: the deep scan treats sale `price` in item master data as operational
  data visible to `bootstrap.read` holders. If the owner considers list prices
  sensitive for some roles, that is a product decision outside this matrix.
- Preflight marker overwrite: a second actor's successful preflight replaces the
  persisted validation marker, so the first actor's in-flight consume fails closed
  with `approval consumption validation missing`. This is fail-closed availability
  behavior, not a security defect; whether preflight should instead be actor-slot
  isolated is an owner/product decision.
