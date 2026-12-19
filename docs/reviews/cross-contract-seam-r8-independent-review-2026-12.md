# Independent Review — Cross-Contract Seam ROUND-8

Date: 2026-12
Reviewer lane: independent, git-aware, docs-only/read-only except this review artifact
Evidence branch: `x/plan-cross-contract-seam-r1`
Evidence range: `8ad55cad6f6d548ab652a259893d44ca06716f13..adfa67ce5f10d70ad2b016b588b78580fee83264`
Evidence commit: `adfa67ce5f10d70ad2b016b588b78580fee83264`
Reference blocker review: `docs/reviews/cross-contract-seam-r7-independent-review-2026-12.md` on `integrate/keeper`

## Verdict

**NEEDS-CHANGES**

ROUND-8 closes the three ROUND-7 blockers mechanically: the `policyRef` reference-shape contract is amended rather than fixture-regenerated, the full-validation claim is explicitly withdrawn down to a fixture-local replication-correspondence oracle, rule 11 is explicitly superseded, the NEG-009/NEG-013 trace text now agrees with the mutation bytes, and the strict no-forgiveness sweep reproduces 15/15 negative mutations plus 2/2 positive fixtures from committed blobs.

The branch is still not ready to integrate. A remaining first-match authority defect is now more explicit, not less: section 3.3A is declared the sole machine outcome authority, but it has no rule that evaluates the binding's own aggregate-state mapping or `observationRelation` time ordering, even though those semantic rules and distinct failure tokens remain in the contract. A machine validator can therefore return `XCSEAM2_REPLICATION_BINDING_VALID` for inputs that directly violate binding semantic invariants.

This is only a docs-contract integration verdict. It is not implementation acceptance, owner approval, executable XG-25 closure, production readiness, or production GO.

## Mechanical method and exact hygiene

Evidence was re-read from exact git objects with `git show <object>:<path>`; the checkout was not treated as evidence for the reviewed lane. I independently implemented scratch oracles outside the repository for canonical JSON, reference resolution, Ed25519 verification, mutation application and normalization, first-match replication validation, binding-index derivation, inventory extraction, Lane-25 baseline stripping, CAS replication/deadline vectors, and coverage canonicalization. No lane report was trusted as evidence.

Exact range hygiene:

- changed files: only `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md`
- diffstat: `1 file changed, 14 insertions(+), 8 deletions(-)`
- `git diff --check 8ad55cad6f6d548ab652a259893d44ca06716f13..adfa67ce5f10d70ad2b016b588b78580fee83264`: clean
- CAS contract blob is byte-identical across the range: `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints
- Lane-25 runbook blob is byte-identical across the range: `ef7c66f8f71c3177f8f8277178692c115004a736` at both endpoints
- canonicalization rule used for the seam machine objects: sorted keys, no insignificant whitespace, raw printable non-ASCII UTF-8, no trailing newline

`npm run verify` was not run because this is a docs-only independent review and the requested evidence is mechanical contract evidence, not implementation behavior.

## ROUND-7 blocker disposition

### XCSEAM-R7-01 — CLOSED: ref resolution is now literally satisfiable

The lane chose the allowed amendment path, not fixture regeneration. The fixture bytes did not change; the rule text did. Section 3.3A now defines three mutually exclusive reference shapes by exact keys:

1. `casSchemaNameRef`: `objectRef`,`schemaName`,`schemaVersion`,`sha256`;
2. `trustSchemaRef`: `contentId`,`digest`,`byteSize`,`kind`,`schemaRef`;
3. `digestRef`: `contentId`,`digest`,`byteSize`.

The embedded `policyRef` remains exactly the digest-only shape observed in ROUND-7, but it is no longer an undocumented missing-`schemaRef` exception: the amended rule defines it as `digestRef`, forbids coercion to a schema-bearing shape, and gives an exact positional contract requiring the target leaf `schemaVersion=="replication-policy.v1"`. The strict oracle enforced exact keys, digest resolution, canonical digest equality, positional schema, byte length, leaf `status=="PASS"`, and artifact equality. Both positive fixtures pass with zero forgiveness.

Positive evidence:

| fixture | typed refs checked | bundle objects | strict outcome |
|---|---:|---:|---|
| POS-001 | 19 | 19 | `XCSEAM2_REPLICATION_BINDING_VALID` |
| POS-002 | 19 | 25 | `XCSEAM2_REPLICATION_BINDING_VALID` |

The count difference is not a forgiveness: extra bundle objects are unreferenced immutable leaf/cas-evidence objects; every typed ref in the declared scope resolved exact. The fixture-local policy leaf canonical length is 175 bytes and matches the `policyRef.byteSize` value after integer conversion.

### XCSEAM-R7-02 — CLOSED: full-validation claim is withdrawn consistently in the lane artifact

Exact grep results over the committed lane artifact:

- `full validation evidence`: 0 occurrences
- `full-validation`: 0 occurrences
- `full Lane-25`: 0 occurrences
- `Lane-25 end-to-end`: 1 occurrence, explicitly negative: fixtures are **not** Lane-25 end-to-end validation evidence
- `fixture-local`: 5 occurrences, all scoping/limiting uses
- `correspondence oracle`: 3 occurrences, all consistent with the downgrade

The ROUND-8 text now says exactly what the evidence is: a fixture-local replication-correspondence oracle. It excludes trusted catalog/epoch validation, epoch validity at signing time, fingerprint-vs-catalog trust anchoring, signing transcript resolution/ceremony, owner custody decisions, executable XG-25, implementation acceptance, production readiness, and production GO. It also states that `signingTranscriptRef` is shape-valid only and unresolved, that the public key is deterministic self-attestation rather than an independent trust anchor, and that the leaf proof schemas are fixture-local minimal objects rather than authoritative upstream proof schemas.

That is the downgrade required by XCSEAM-R7-02. The remaining cryptographic claim is narrowed correctly: real Ed25519 primitive verification only, not Lane-25 end-to-end validation closure.

### XCSEAM-R7-03 — CLOSED: scalar precedence and exact traces are harmonized

Section 3.3 rule 11 now carries an explicit `ROUND-8 supersession`: scalar truth is recomputed directly from underlying CAS/trust evidence copies; rows are derived claims and never source scalar truth. Row-derived counts are diagnostic only after underlying validation and row validation, and cannot move the outcome earlier or alter first-match authority. The text says it supersedes all older wording that counted positive scalars from rows.

The machine authority note at section 3.3 also says section 3.3A is the sole executable machine-byte outcome authority when ordering prose is in tension. For the scalar conflict specifically, rule 11 is now aligned with 3.3A rather than merely implicitly overridden.

The two false exact traces are corrected:

- NEG-009 now says the underlying CAS evidence has a duplicate `(offsite-a,copy-1)` pair. The machine mutation is exactly `appendArrayElement` of `DUPLICATE_OF:offsite-a:copy-1`; evidence refs do still resolve.
- NEG-013 now says UNKNOWN stale makes offsite-b non-countable, positive CAS domains recompute to 1 (`offsite-a`), while stored `bytesAvailable` remains 2. That arithmetic agrees with the mutation bytes.

The ROUND-8 oracle metadata determination is accurate: the machine `exactReason` fields already agreed with those corrected facts, so descriptor bytes did not need regeneration. All 15 canonical descriptor byte lengths/digests still match the published table exactly, and the published precedence-rule column matches the independently reproduced first-match rule for every vector.

## Strict no-forgiveness sweep re-execution

I re-executed extraction, canonicalization, digest comparison, mutation application, five-step normalization, Ed25519 verification, ref resolution, and first-match validation directly from the committed blob. No policy-ref forgiveness or other exception was present.

### Positive fixtures

| fixture | canonical bytes/digest | stripped report bytes/digest | protected metadata digest | Ed25519 | verdict |
|---|---|---|---|---|---|
| POS-001 | 27312 / `9f91f7a6484b7e583677cf7869a2f347ff217cdc0da28bd8fb39423e31572716` | 8055 / `543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a` | `14b96afce7915ae71a2d3d594a9bc259d3f5314601509d8cecd2ee4c60791a62` | PASS | `XCSEAM2_REPLICATION_BINDING_VALID` |
| POS-002 | 33599 / `ad889ab9b38657afc143b1b085508bb242234b9138cbb4564cf660ae2333fbf3` | 8053 / `418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909` | `30e578f95ff43f8b76c586dca09fb2cb46bebd54b32b79f6677ff5c8dca0097e` | PASS | `XCSEAM2_REPLICATION_BINDING_VALID` |

Fixture public-key fingerprint recomputed from the public deterministic seed: `5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06`.

Embedded CAS evidence canonical digests matched the binding refs exactly: `8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999` for POS-001 and `c0bf9481fe770c4843124d0ad094c32cee88f12bb56f2944e726582baa50f2e8` for POS-002. Evidence-bundle canonical digest keys recomputed exactly for every bundle object in both fixtures.

### Negative mutations

| vector | reproduced verdict | expected | rule |
|---|---|---|---:|
| `XCSEAM2-REP-NEG-001` | `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` | same | 2 |
| `XCSEAM2-REP-NEG-002` | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | same | 5 |
| `XCSEAM2-REP-NEG-003` | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | same | 5 |
| `XCSEAM2-REP-NEG-004` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | same | 7 |
| `XCSEAM2-REP-NEG-005` | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | same | 3 |
| `XCSEAM2-REP-NEG-006` | `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` | same | 4 |
| `XCSEAM2-REP-NEG-007` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | same | 7 |
| `XCSEAM2-REP-NEG-008` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | same | 7 |
| `XCSEAM2-REP-NEG-009` | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | same | 3 |
| `XCSEAM2-REP-NEG-010` | `XCSEAM2_BINDING_SCHEMA_INVALID` | same | 1 |
| `XCSEAM2-REP-NEG-011` | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | same | 5 |
| `XCSEAM2-REP-NEG-012` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | same | 7 |
| `XCSEAM2-REP-NEG-013` | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | same | 3 |
| `XCSEAM2-REP-NEG-014` | `XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED` | same | 6 |
| `XCSEAM2-REP-NEG-015` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | same | 7 |

Result: **15/15 negative mutations exact, 2/2 positive fixtures exact, zero forgiveness**.

Rows were not consulted before rule 7 in the independent oracle. NEG-004 reaches rule 7 because underlying scalar evidence remains coherent after row removal. NEG-012 and NEG-015 pass trust-report internal consistency through the second positive copy in domain `offsite-a` and are caught later as row-level positive asymmetry/fabrication. NEG-014 reaches rule 6 from underlying union cardinality 257 before row comparison.

## Regression invariants

All requested regression invariants recompute intact:

| invariant | independent result |
|---|---|
| ADV-006 inventory | 679 bytes, SHA-256 `4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026`; extracted refs `{1111...,2222...,3333...}` vs source `{1111...,2222...}`, producing `XCSEAM_BINDING_INDEX_INVALID` |
| ADV-006 byte grammar probes | exact-64 accepted; byte-65 non-hex accepted after exact 64; 65-hex rejected; 63-hex rejected; uppercase rejected; CRLF handled |
| ADV-007 | same-scope/same-epoch divergent digest rejects as `XCSEAM_BINDING_INDEX_INVALID` |
| Binding-index derivation | ADV-001, ADV-002, ADV-003, ADV-004, ADV-005, ADV-008 entries/conflicts reproduce bit-exact; ADV-008 yields exactly one `TRUST_DIGEST_AMBIGUOUS` record with participants `1111...`, `2222...`, `3333...` and suppresses PAIR |
| Lane-25 catalog baseline | stored 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330`; stripped 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| Lane-25 transcript baseline | stored 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2`; stripped 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |
| Lane-25 report baseline | stored 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6`; stripped 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` |
| Canonical raw-UTF-8 coverage artifact | raw UTF-8 canonicalization: 8927 bytes / `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`; escaped printable non-ASCII variant: 8987 bytes / `23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e` |
| CAS replication/deadline oracle | 10/10 exact: NV-DL-001, NV-DL-002, NV-REP-001 through NV-REP-008 |
| Legal-hold/CAS contract bytes | byte-identical across the reviewed range; blob `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints |
| `LANE25-R2-B10` | still `BLOCKED`; `closureEvidencePointers=[]`; `verdictEvidence="NONE"`; non-claims include `NOT_EXECUTABLE_VERIFICATION`, `NOT_PRODUCTION_GO`, `NOT_REGISTRY_RATIFIED` |
| Lane 28 / XG-25 | still hard-blocked in dependency status: `DEP-XG25-01` has `status="OWNER_DECISION_ABSENT"`, `finalReportStatus="STILL_BLOCKED"`, empty owner/validator/golden-vector/independent-acceptance refs, `proofKinds=["NONE"]`, stop token `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT` |

## Numbered blocker

### XCSEAM-R8-01 — 3.3A is sole machine authority but omits aggregate-state and time-order validation

ROUND-8 added this machine authority note before semantic rules 1-15: for the executable machine-byte oracle, first-match precedence in section 3.3A is the only outcome authority, and section 3.3A supersedes ordering prose for machine validation.

That makes the following omission decisive:

- semantic rule 12 requires exact positive aggregate state/boundary mapping and assigns `XCSEAM2_REPLICATION_STATE_MISMATCH`;
- semantic rule 14 requires exact `observationRelation` time ordering and assigns `XCSEAM2_REPLICATION_TIME_ORDER_INVALID`;
- both outcome tokens remain in the closed outcome vocabulary;
- neither check appears anywhere in the section 3.3A first-match rules 1-8;
- therefore the sole machine authority can return binding-valid while the binding violates its own semantic invariants.

This is not hypothetical prose disagreement. I constructed two minimal probes from POS-001 without changing any underlying evidence, digest, signature, scalar, row, or ref:

| probe | semantic violation | section 3.3A machine outcome |
|---|---|---|
| set `binding.observationRelation="TRUST_INPUT_TO_CAS"` while `cas=2000`, `trust=2100` | rule 14 requires trust time `<=` CAS time for that relation; `2100 <= 2000` is false | `XCSEAM2_REPLICATION_BINDING_VALID` |
| set `binding.casReplicationSummary.availabilityUnitState="UNAVAILABLE"` while underlying CAS and trust positive aggregate state remain `AVAILABLE` | rule 12 positive aggregate mapping is not exact | `XCSEAM2_REPLICATION_BINDING_VALID` |

The outcome vocabulary also still describes `XCSEAM2_REPLICATION_STATE_MISMATCH` as a violation of “mapping rule 8”, although the positive aggregate mapping rule is numbered 12 in the current text. That stale cross-reference is minor compared with the executable omission, but it confirms that state/time authority was not fully harmonized.

Required fix: either incorporate aggregate-state/boundary validation and `observationRelation` time-order validation into section 3.3A at exact first-match positions, with machine vectors for both failure classes and no outcome collapse, or explicitly remove/narrow those semantic rules and their closed outcome tokens. If they remain binding invariants, `XCSEAM2_REPLICATION_BINDING_VALID` must not be reachable when either is violated. Correct the stale rule-number reference as part of the same harmonization.

## Residual determinations

- `signingTranscriptRef`: acceptable exact scoping after the ROUND-8 downgrade; shape-valid only, unresolved, not Lane-25 ceremony evidence.
- Leaf proofs: fixture-local only; sufficient for the replication-correspondence oracle, not upstream proof validity or production-shaped assurance.
- Real Ed25519 signature: cryptographically valid over the fixture preimage but self-attested because the secret seed is public. This is acceptable for the narrowed oracle and is not a trust anchor.
- XG-25/LANE25-R2-B10: still honestly blocked. Nothing in this review closes executable XG-25, owner custody decisions, implementation dispatch, or production readiness.

## Final determination

ROUND-8 does close `XCSEAM-R7-01`, `XCSEAM-R7-02`, and `XCSEAM-R7-03` byte-exactly, and the strict sweep and requested regression invariants pass. Integration is still blocked by `XCSEAM-R8-01` because the sole machine outcome authority is incomplete against binding semantic invariants that the same contract keeps mandatory.

Exact verdict: **NEEDS-CHANGES** with blocker `XCSEAM-R8-01`.

No implementation, merge, PR, owner decision, executable-gate closure, production readiness, or production GO is claimed.
