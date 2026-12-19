# Independent Review — Cross-Contract Seam ROUND-9

Review object: `x/plan-cross-contract-seam-r1` tip `1b882eb4ee61df79e440dd87460b4c56d4e36f43`  
Range reviewed: `adfa67ce5f10d70ad2b016b588b78580fee83264..1b882eb4ee61df79e440dd87460b4c56d4e36f43`  
Reference blocker review: `docs/reviews/cross-contract-seam-r8-independent-review-2026-12.md` on `integrate/keeper`  
Review branch base: `integrate/keeper` tip `faa8d8d4307839ea4b1136d347cf2f301c42c320`

## Verdict

**NEEDS-CHANGES**

ROUND-9 closes the narrow ROUND-8 omission byte-exactly: machine first-match rule 8 now evaluates the exact aggregate state/boundary tuple, rule 9 now evaluates `observationRelation` ordering, the precedence placement is justified, both new negative vectors are canonical-byte exact, and the strict sweep reproduces 17/17 negative mutations, 3/3 positive mutation controls, and 2/2 positive fixtures. The stale cross-reference now correctly distinguishes semantic rule 12 from machine first-match rule 8.

Integration is still blocked by a new mechanical blocker, `XCSEAM-R9-01`. The new checks compare only the two binding-side summary objects with each other. They do not establish that those summary objects faithfully represent the referenced underlying CAS evidence and trust quorum entry for aggregate state/boundary/time. I constructed three minimal mutated bindings whose referenced evidence remains internally valid and cryptographically valid but whose binding-side state/time claims are false; all three still return terminal `XCSEAM2_REPLICATION_BINDING_VALID`. One probe overclaims `AVAILABLE` while both underlying aggregates are `UNAVAILABLE` with zero positive domains.

This is only a docs-contract integration verdict. It is not implementation acceptance, owner approval, executable XG-25 closure, production readiness, or production GO.

## Mechanical method and exact hygiene

Evidence was re-read from exact git objects with `git show <object>:<path>`; the checkout was not treated as evidence for the reviewed lane. I independently implemented scratch oracles outside the repository for canonical JSON, reference resolution, Ed25519 verification, mutation application and normalization, first-match replication validation, binding-index derivation, inventory extraction, Lane-25 baseline stripping, CAS replication/deadline vectors, scanner byte probes, and coverage canonicalization. No lane report was trusted as evidence.

Exact range hygiene:

- range commit count/shape: one commit, one file, `258 insertions(+), 6 deletions(-)`;
- changed file: only `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md`;
- `git diff --check`: clean;
- seam blob changed exactly `9233737d721cc4b5548035fdebba1f0a0f7810aa` -> `ddffbbecc770f5e13418176d3f6460d3f97877a7`;
- CAS contract blob byte-identical across the range: `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints;
- Lane-25 runbook blob byte-identical across the range: `ef7c66f8f71c3177f8f8277178692c115004a736` at both endpoints.

## ROUND-8 closure determination

`XCSEAM-R8-01` is closed in its narrow stated form:

- section 3.3A first-match rule 8 is `XCSEAM2_REPLICATION_STATE_MISMATCH` and recognizes exactly the three terminal tuples `("AVAILABLE","AVAILABLE","availability-valid")`, `("DEGRADED","DEGRADED","content-valid-degraded")`, and `("UNAVAILABLE","UNAVAILABLE","unavailable")`;
- section 3.3A first-match rule 9 is `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` and implements the two directional orderings, with `INDEPENDENT_PARALLEL` unordered;
- terminal success moved from old rule 8 to rule 10;
- the ROUND-9 precedence paragraph explicitly places aggregate state after copy correspondence and time immediately before success, preserving old rules 1-7;
- outcome vocabulary retains both tokens distinctly;
- the stale cross-reference is corrected: line-level text now says semantic rule 12 / machine first-match rule 8, not rule 8 -> rule 12.

The two original ROUND-8 reviewer probes now fail closed exactly as required:

| probe | independent outcome |
|---|---|
| `observationRelation="TRUST_INPUT_TO_CAS"` with CAS binding time `2000`, trust binding time `2100` | `XCSEAM2_REPLICATION_TIME_ORDER_INVALID`, rule 9 |
| binding CAS summary `UNAVAILABLE` while trust tuple remains `AVAILABLE/availability-valid` | `XCSEAM2_REPLICATION_STATE_MISMATCH`, rule 8 |

## Strict machine sweep, zero forgiveness

Positive fixtures:

| fixture | canonical bytes | canonical SHA-256 | outcome | first-match rule | signature evidence |
|---|---:|---|---|---|---|
| `XCSEAM2-REP-POS-001` | 27312 | `9f91f7a6484b7e583677cf7869a2f347ff217cdc0da28bd8fb39423e31572716` | `XCSEAM2_REPLICATION_BINDING_VALID` | rule 10 | Ed25519 PASS; stripped report 8055 bytes; protectedMetadataDigest `14b96afce7915ae71a2d3d594a9bc259d3f5314601509d8cecd2ee4c60791a62` |
| `XCSEAM2-REP-POS-002` | 33599 | `ad889ab9b38657afc143b1b085508bb242234b9138cbb4564cf660ae2333fbf3` | `XCSEAM2_REPLICATION_BINDING_VALID` | rule 10 | Ed25519 PASS; stripped report 8053 bytes; protectedMetadataDigest `30e578f95ff43f8b76c586dca09fb2cb46bebd54b32b79f6677ff5c8dca0097e` |

Mutation vectors. “exact” means independently recanonicalized descriptor byte length, SHA-256, first-match rule, and outcome all agree with the committed table:

| vector | canonical SHA-256 | bytes | rule | outcome | status |
|---|---|---:|---:|---|---|
| `XCSEAM2-REP-NEG-001` | `dadcbe941be5efcad20e880d53e9ac23ed0c57f1cb383464602e548e452220c7` | 1205 | 2 | `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-002` | `93bff1d66d79c8796e621bb53ced15b1a19d9d2eafa87d9836872012462e8964` | 1142 | 5 | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-003` | `1beef8672ef3caaa340ba4dbd127fa91b277a5e5cee2afa9e80bae09bd227467` | 1151 | 5 | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-004` | `840ef6442e4e3f73d1dbccf732b50a4a67203f7734775b35e9d82a9b8b9dbea6` | 1103 | 7 | `XCSEAM2_REPLICATION_COPY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-005` | `972b3e497d95043eb1ce9f5b1fbc44850b8329f5d1b5ed7dd6d0c949e2ca813f` | 1188 | 3 | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | exact |
| `XCSEAM2-REP-NEG-006` | `0a939a48cbe7f0a22d013d203d904a4934f445099008e1d393ccb39641aeb93a` | 1752 | 4 | `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` | exact |
| `XCSEAM2-REP-NEG-007` | `56e31fd237f146d75f2d8a170fe5e6bf11b61a4bc40989f5cbfb5adcd6662651` | 2023 | 7 | `XCSEAM2_REPLICATION_COPY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-008` | `2c1468a497d224466e62a02fabb9f315e9be481d413fdeddc91c6ee9eb16b6b7` | 1249 | 7 | `XCSEAM2_REPLICATION_COPY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-009` | `9573ac5c41f1f1dd5079e1a3f48d6c5fc60f33e402e4b7894a3fb6ad890b0316` | 1149 | 3 | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | exact |
| `XCSEAM2-REP-NEG-010` | `901b09be9283d01b7af7982e353a95af27860c8e796170c8b11e8924131b55df` | 1182 | 1 | `XCSEAM2_BINDING_SCHEMA_INVALID` | exact |
| `XCSEAM2-REP-NEG-011` | `05846e1ed1e324fe6580ae220e91348710553f6b5fe940834d35fdc1bf28de00` | 1165 | 5 | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-012` | `22663530875a05f255ec1d9c85d3a75ed3a7850b41b5b92eb90029a0ca00ef42` | 1268 | 7 | `XCSEAM2_REPLICATION_COPY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-013` | `2336841d69213a1dcb80c58862f66a3eeb78b287e49507e2afb53bc874bf0444` | 1177 | 3 | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | exact |
| `XCSEAM2-REP-NEG-014` | `0d4b62cc8d8076a6c1dbecf161dec34acf0f06e4a45a97bf0fba34e5da08c668` | 1242 | 6 | `XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED` | exact |
| `XCSEAM2-REP-NEG-015` | `bd5033b0d965c5ae7ba79ed8e54cb0ec232bf93a5b715bf4af99a14de3ac2c7d` | 1283 | 7 | `XCSEAM2_REPLICATION_COPY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-016` | `65ed5015bd069c950f6d9e2779efb072ff8610576b9465790a6045564ef01408` | 1198 | 8 | `XCSEAM2_REPLICATION_STATE_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-017` | `4f2698e11d6776666d1ccb7e001f3882bfb4264f6c4371328846b8a43ea40e2d` | 1165 | 9 | `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` | exact |
| `XCSEAM2-REP-POS-CTRL-001` | `0f7fc06264d053b52d14e03ef7694a40b6c9147a7e2eb1f1a31c685e9d26f9d6` | 1159 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |
| `XCSEAM2-REP-POS-CTRL-002` | `360940be10e8ddf356a0f04addfb097a393ae96b5aa76bf6b8a009da06a963e9` | 1327 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |
| `XCSEAM2-REP-POS-CTRL-003` | `e2ceceff8dbba8b4f20e0467b40be2d1609b44099ac118aacc702d5d24af5363` | 5170 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |

Result: **17/17 negative mutations exact, 3/3 positive mutation controls exact, 2/2 positive fixtures exact, zero forgiveness**. Both embedded positive report signatures verify as real Ed25519 signatures over the exact fixture preimage. As the contract itself states, this is fixture self-attestation and not a trust anchor.

## Regression invariants

All requested regression invariants recompute intact:

| invariant | independent result |
|---|---|
| ADV-006 inventory | 679 bytes, SHA-256 `4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026`; extracted refs `{1111...,2222...,3333...}` vs source `{1111...,2222...}`, yielding `XCSEAM_BINDING_INDEX_INVALID` |
| ADV-006 byte grammar probes | exact-64 accepted; byte-65 non-hex accepted after exact 64; 65-hex rejected; 63-hex rejected; uppercase rejected; CRLF handled |
| ADV-007 | same-scope/same-epoch divergent digest rejects as `XCSEAM_BINDING_INDEX_INVALID` |
| Binding-index derivation | 6/6 exact: ADV-001, ADV-002, ADV-003, ADV-004, ADV-005, ADV-008 entries/conflicts reproduce bit-exact; ADV-008 yields exactly one `TRUST_DIGEST_AMBIGUOUS` record with participants `1111...`, `2222...`, `3333...` and suppresses PAIR |
| Lane-25 catalog baseline | stored 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330`; stripped 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| Lane-25 transcript baseline | stored 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2`; stripped 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |
| Lane-25 report baseline | stored 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6`; stripped 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` |
| Canonical raw-UTF-8 coverage artifact | raw UTF-8 canonicalization: 8927 bytes / `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`; escaped printable non-ASCII variant: 8987 bytes / `23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e` |
| CAS replication/deadline oracle | 10/10 exact: NV-DL-001, NV-DL-002, NV-REP-001 through NV-REP-008 |
| Legal-hold/CAS contract bytes | byte-identical across the reviewed range; blob `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints |
| `LANE25-R2-B10` | still `BLOCKED`; `closureEvidencePointers=[]`; `verdictEvidence="NONE"`; coverage top-level non-claims include `NOT_EXECUTABLE_VERIFICATION`, `NOT_PRODUCTION_GO`, `NOT_REGISTRY_RATIFIED` |
| Lane 28 / XG-25 | still hard-blocked in dependency status: `DEP-XG25-01` has `status="OWNER_DECISION_ABSENT"`, `finalReportStatus="STILL_BLOCKED"`, empty owner/validator/golden-vector/independent-acceptance refs, `proofKinds=["NONE"]`, stop token `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT` |

## Numbered blocker

### XCSEAM-R9-01 — binding summary state/time are unanchored to the referenced evidence

Section 3.3A is still the sole machine outcome authority, but its new aggregate/time rules evaluate only these binding-side fields:

- `binding.casReplicationSummary.availabilityUnitState` and `evaluatedAtUtcMicros`;
- `binding.trustReplicationQuorum.quorumState`, `availabilityBoundary`, and `evaluatedAtUtcMicros`.

Rule 3 validates the referenced CAS evidence and trust report internally. Rule 5 compares scalar counts with those underlying objects. Rule 7 compares copy rows. No rule requires the binding aggregate state/boundary/time fields to equal, or otherwise be a defined total function of, the corresponding fields in the referenced `casEvidence` and applicable `replicationQuorums[]` entry. Consequently the machine oracle accepts bindings whose scalar/copy correspondence is intact but whose declared aggregate availability or observation time is false.

Minimal probes, all constructed by the contract's own mutation mechanics and digest/signature normalization:

| probe | base | semantic defect | mutations | section 3.3A outcome |
|---|---|---|---|---|
| `R9-ADV-S1-underlying-unavailable-binding-overclaims-available` | `XCSEAM2-REP-POS-002` | underlying evidence/report remain UNAVAILABLE/UNAVAILABLE/unavailable with zero positive domains; only binding summaries overclaim AVAILABLE | `binding.casReplicationSummary.availabilityUnitState="AVAILABLE"`; `binding.trustReplicationQuorum.quorumState="AVAILABLE"`; `binding.trustReplicationQuorum.availabilityBoundary="availability-valid"` | `XCSEAM2_REPLICATION_BINDING_VALID` rule 10 |
| `R9-ADV-S2-underlying-available-binding-consistently-downgrades` | `XCSEAM2-REP-POS-001` | underlying evidence/report remain AVAILABLE; binding summaries consistently but falsely claim UNAVAILABLE tuple | `binding.casReplicationSummary.availabilityUnitState="UNAVAILABLE"`; `binding.trustReplicationQuorum.quorumState="UNAVAILABLE"`; `binding.trustReplicationQuorum.availabilityBoundary="unavailable"` | `XCSEAM2_REPLICATION_BINDING_VALID` rule 10 |
| `R9-ADV-T1-binding-time-falsified-to-satisfy-relation` | `XCSEAM2-REP-POS-001` | underlying casEvidence.evaluatedAtUtcMicros remains 2000 and applicable quorum evaluatedAtUtcMicros remains 2100; binding-only time is falsified to 2200 | `binding.observationRelation="TRUST_INPUT_TO_CAS"`; `binding.casReplicationSummary.evaluatedAtUtcMicros="2200"` | `XCSEAM2_REPLICATION_BINDING_VALID` rule 10 |

The first probe is decisive. POS-002's underlying CAS evidence is `UNAVAILABLE`, its applicable trust quorum is `UNAVAILABLE`/`unavailable`, and positive domain counts are zero. Changing only the binding-side summaries to `AVAILABLE`/`AVAILABLE`/`availability-valid` still reaches terminal success because rule 8 sees an exact tuple and no other rule anchors that tuple to the referenced evidence. A supposedly valid cross-contract replication binding can therefore overclaim availability.

The time probe is the same class of defect. Rule 9 orders only the binding-side decimal fields. A binding can choose a new CAS-side timestamp that satisfies `TRUST_INPUT_TO_CAS` even though the underlying referenced evidence timestamps remain in the opposite order. This makes the machine outcome consistent with the letter of rule 9 but not with the binding's evidence claim.

This blocker is not a demand for upstream Lane-25 closure or production assurance. It is entirely inside the declared fixture-local correspondence scope: the fixture embeds both underlying objects, resolves both refs, and claims to bind them. The positive controls themselves preserve state/time coherence by mutating underlying and binding fields together, but no machine rule enforces that coherence. Either the summaries must be exact mirrors/derived total functions of the resolved evidence, or the contract must explicitly redefine them as independent binding-local observations and downgrade the meaning of `XCSEAM2_REPLICATION_BINDING_VALID` accordingly. The current text does neither.

Required remediation shape (exact token placement is lane-owned):

1. Add explicit machine-validated fidelity between `binding.casReplicationSummary` and resolved `casEvidence`, at minimum aggregate state, blockers where applicable, and `evaluatedAtUtcMicros`.
2. Add explicit machine-validated fidelity between `binding.trustReplicationQuorum` and the exactly-one applicable trust quorum entry, at minimum `quorumState`, `availabilityBoundary`, and `evaluatedAtUtcMicros`.
3. Place the checks in first-match authority before aggregate cross-mapping/time ordering can produce success, and add byte-exact negative vectors for consistent overclaim, consistent downgrade, and falsified time.
4. Keep ROUND-9 rules 8/9; they are necessary but not sufficient.

## Residual determinations

- `signingTranscriptRef`: acceptable exact scoping after the ROUND-8 downgrade; shape-valid only, unresolved, not Lane-25 ceremony evidence.
- Leaf proofs: fixture-local only; sufficient for the replication-correspondence oracle, not upstream proof validity or production-shaped assurance.
- Real Ed25519 signature: cryptographically valid over the fixture preimage but self-attested because the secret seed is public. This is acceptable for the narrowed oracle and is not a trust anchor.
- XG-25/LANE25-R2-B10: still honestly blocked. Nothing in this review closes executable XG-25, owner custody decisions, implementation dispatch, or production readiness.

## Final determination

ROUND-9 closes `XCSEAM-R8-01` byte-exactly and the requested sweep/regression invariants pass. Integration remains blocked because `XCSEAM-R9-01` leaves the sole machine authority able to terminal-validate availability and causal-time claims contradicted by the very evidence objects the binding references.

Exact verdict: **NEEDS-CHANGES** with blocker `XCSEAM-R9-01`.

No implementation, merge, PR, owner decision, executable-gate closure, production readiness, or production GO is claimed.
