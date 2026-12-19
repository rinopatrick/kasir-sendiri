# Independent Review — Cross-Contract Seam ROUND-10

Review object: `x/plan-cross-contract-seam-r1` tip `83a53db169f9230e5f1374cf74d64582aa42e16c`  
Range reviewed: `1b882eb4ee61df79e440dd87460b4c56d4e36f43..83a53db169f9230e5f1374cf74d64582aa42e16c`  
Reference blocker review: `docs/reviews/cross-contract-seam-r9-independent-review-2026-12.md` on `integrate/keeper`  
Review branch base: `integrate/keeper` tip `8adc2584e1faa806ec1400edc380ed85b5dd98ce`

## Verdict

**READY-INTEGRATE**

ROUND-10 closes blocker `XCSEAM-R9-01`. The binding summaries are now machine-constrained as exact mirrored projections of the resolved underlying CAS evidence and the exactly-one applicable trust quorum entry; first-match rule `7A` is placed after copy correspondence and before aggregate-state rule 8, time-ordering rule 9, and terminal success rule 10; the failure token is distinct and is not collapsed into state mismatch; and the strict independent sweep reproduces every committed positive fixture, mutation vector, positive control, regression invariant, and all three ROUND-9 reviewer probe classes byte-exactly.

This is only a docs-contract integration verdict. It is not implementation acceptance, owner approval, executable XG-25 closure, production readiness, or production GO.

## Mechanical method and exact hygiene

Evidence was re-read from exact git objects with `git show <object>:<path>`; the checkout was not treated as evidence for the reviewed lane. I independently implemented scratch oracles outside the repository for canonical JSON, typed digest/ref resolution, mutation selectors and special mutation operations, fixture digest/signature normalization, Ed25519 verification, first-match replication rules 1 through 10 including rule 7A, binding-index derivation, inventory byte extraction, Lane-25 baseline stripping, CAS replication/deadline vectors, scanner byte probes, and coverage canonicalization. No lane report was trusted as evidence.

Exact range hygiene:

- range commit count/shape: one commit, one file, `255 insertions(+), 12 deletions(-)`;
- changed file: only `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md`;
- `git diff --check`: clean;
- seam blob changed exactly `ddffbbecc770f5e13418176d3f6460d3f97877a7` -> `059c6be5d5a93241160fa46cf6aa9bcfd053191d`;
- CAS contract blob byte-identical across the range: `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints;
- Lane-25 runbook blob byte-identical across the range: `ef7c66f8f71c3177f8f8277178692c115004a736` at both endpoints.

## ROUND-9 blocker closure determination

`XCSEAM-R9-01` is closed. The machine contract now contains all three required anchoring mechanisms:

1. **Exactly-one applicable quorum selection is machine-exact.** The candidate set is exactly `{q in trustVerificationReport.replicationQuorums[] | q.artifactContentId == binding.artifactIdentity.trustArtifactContentId}`; cardinality zero is coverage-absent, cardinality greater than one is hard invalid, and the text explicitly excludes first/lexicographic/state/time tie-breaks.
2. **CAS summary fidelity is total and exact.** `binding.casReplicationSummary` must byte-mirror resolved `casEvidence` for `artifactContentId`, `requiredQuorum`, `bytesAvailable`, `availabilityUnitState`, `trustInputAvailable`, `anchorAvailable`, and `evaluatedAtUtcMicros`; `compositeBlockers` is an ordered-array deep equality. Scalar conjuncts already fail at rule 5, while the remaining state/time/blocker conjuncts fail at rule 7A before success.
3. **Trust summary fidelity is total and exact.** `binding.trustReplicationQuorum` must byte-mirror the selected quorum entry for `artifactContentId`, `quorumState`, and `availabilityBoundary`; `requiredIndependentCopies`, `writeQuorum`, `verifiedIndependentCopyCount`, and `evaluatedAtUtcMicros` compare as u64 integers after canonical decimal conversion.

The precedence placement is exact in the authoritative first-match list: `7A. XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` occurs after copy-level rule 7 and before `8. XCSEAM2_REPLICATION_STATE_MISMATCH`, `9. XCSEAM2_REPLICATION_TIME_ORDER_INVALID`, and `10. XCSEAM2_REPLICATION_BINDING_VALID`. Outcome vocabulary carries `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` as a distinct token with meaning tied to unresolved/unmirrored evidence, distinct from anchored tuple mismatch rule 8 and anchored time-order mismatch rule 9.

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
| `XCSEAM2-REP-NEG-016` | `bbb6608c869e820904e6c6d5a7419c4efaf6f0d7ef64f8aec8d5eb1996a44e0d` | 1242 | 7A | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-017` | `4f2698e11d6776666d1ccb7e001f3882bfb4264f6c4371328846b8a43ea40e2d` | 1165 | 9 | `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` | exact |
| `XCSEAM2-REP-NEG-018` | `c9c47e480a42934fff0b0b969c9b9decb4d79caca2e1467a35cf377ca6790431` | 1456 | 7A | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-019` | `677f6c5abc7691174f2d3d92fccb2086b78e7037ac13b6a0eee92c8e48df2ad8` | 1436 | 7A | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-020` | `17119b3756dcebcf5efc89b9808cb3d4638c60b38db9103143ccf2c0ccf91939` | 1314 | 7A | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` | exact |
| `XCSEAM2-REP-NEG-021` | `182c2256c3e6cb8543fa41efac51d5721d26aeaceb0e8b0bcb3b4319f7f9525e` | 5206 | 8 | `XCSEAM2_REPLICATION_STATE_MISMATCH` | exact |
| `XCSEAM2-REP-POS-CTRL-001` | `0f7fc06264d053b52d14e03ef7694a40b6c9147a7e2eb1f1a31c685e9d26f9d6` | 1159 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |
| `XCSEAM2-REP-POS-CTRL-002` | `360940be10e8ddf356a0f04addfb097a393ae96b5aa76bf6b8a009da06a963e9` | 1327 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |
| `XCSEAM2-REP-POS-CTRL-003` | `e2ceceff8dbba8b4f20e0467b40be2d1609b44099ac118aacc702d5d24af5363` | 5170 | 10 | `XCSEAM2_REPLICATION_BINDING_VALID` | exact |

Result: **21/21 negative mutations exact, 3/3 positive mutation controls exact, 2/2 positive fixtures exact, zero forgiveness**. The sweep total intentionally increased from ROUND-9 because the contract now has byte-exact vectors for all three ROUND-9 probe classes plus `XCSEAM2-REP-NEG-021`, which preserves coherent-fidelity rule-8 coverage. `XCSEAM2-REP-NEG-016` is deliberately reclassified from rule 8 to rule 7A; its mutation fields remain binding-only state falsification but now fail earlier at fidelity.

## Independent reproduction of the three ROUND-9 reviewer probes

I reconstructed the probes independently rather than merely trusting vector IDs. Each probe keeps the underlying evidence/report unchanged and mutates only the binding-side claims identified in ROUND-9:

| probe | semantic defect retested | independent outcome |
|---|---|---|
| `R9-ADV-S1` | underlying POS-002 remains UNAVAILABLE/UNAVAILABLE/unavailable with zero positive domains; binding overclaims AVAILABLE | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH`, rule 7A — fail closed |
| `R9-ADV-S2` | underlying POS-001 remains AVAILABLE; binding consistently downgrades to UNAVAILABLE tuple | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH`, rule 7A — fail closed |
| `R9-ADV-T1` | underlying times remain CAS 2000/trust 2100; binding-only CAS time is falsified to 2200 under TRUST_INPUT_TO_CAS | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH`, rule 7A — fail closed |

The first probe is decisive in the opposite direction from ROUND-9: the overclaim no longer reaches terminal success. It fails closed at rule 7A because `binding.casReplicationSummary.availabilityUnitState` is not mirrored from resolved evidence. The time probe likewise fails before rule 9 because the binding-side time is not the evidence time.

## Regression invariants

All requested regression invariants recompute intact:

| invariant | independent result |
|---|---|
| ADV-006 inventory | 679 bytes, SHA-256 `4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026`; extracted refs `1111...`, `2222...`, `3333...` vs source `1111...`, `2222...`, yielding `XCSEAM_BINDING_INDEX_INVALID` |
| ADV-006 byte grammar probes | exact-64 accepted; byte-65 non-hex accepted after exact 64; 65-hex rejected; 63-hex rejected; uppercase rejected; CRLF handled |
| ADV-007 | same-scope/same-epoch divergent digest rejects as `XCSEAM_BINDING_INDEX_INVALID` |
| Binding-index derivation | 6/6 exact: ADV-001 through ADV-005 and ADV-008 entries/conflicts reproduce bit-exact |
| Lane-25 catalog baseline | stored 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330`; stripped 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| Lane-25 transcript baseline | stored 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2`; stripped 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |
| Lane-25 report baseline | stored 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6`; stripped 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` |
| Canonical raw-UTF-8 coverage artifact | raw UTF-8 canonicalization: 8927 bytes / `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`; escaped printable non-ASCII variant: 8987 bytes / `23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e` |
| CAS replication/deadline oracle | 10/10 exact: NV-DL-001, NV-DL-002, NV-REP-001 through NV-REP-008 |
| Legal-hold/CAS contract bytes | byte-identical across the reviewed range; blob `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints |
| `LANE25-R2-B10` | still `BLOCKED`; `closureEvidencePointers=[]`; `verdictEvidence="NONE"`; coverage non-claims `['NOT_EXECUTABLE_VERIFICATION', 'NOT_PRODUCTION_GO', 'NOT_REGISTRY_RATIFIED']` |
| Lane 28 / XG-25 | still hard-blocked in dependency status: `DEP-XG25-01` has `status="OWNER_DECISION_ABSENT"`, `finalReportStatus="STILL_BLOCKED"`, empty owner/validator/golden-vector/independent-acceptance refs, `proofKinds=["NONE"]`, stop token `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT` |

## Residual determinations

- `signingTranscriptRef`: remains shape-valid only, unresolved, and not Lane-25 ceremony evidence; this is acceptable inside the narrowed fixture-local replication-correspondence oracle.
- Leaf proofs: fixture-local only; sufficient for this oracle, not upstream proof validity or production-shaped assurance.
- Real Ed25519 signature: cryptographically valid over the exact fixture preimage but self-attested because the secret seed is public. This is acceptable for the narrowed oracle and is not a trust anchor.
- XG-25/LANE25-R2-B10: still honestly blocked. Nothing in this review closes executable XG-25, owner custody decisions, implementation dispatch, or production readiness.
- The three probe vectors mutate both CAS-side and trust-side summary state together and therefore do not isolate every trust-only fidelity conjunct as separate vectors. This is not a blocker here because the machine fidelity rule is explicit and total, the scalar conjuncts already fail at rule 5, and the requested probe classes are byte-exactly covered; it is recorded only as vector-granularity scope, not as a semantic hole.

## Final determination

ROUND-10 closes `XCSEAM-R9-01` byte-exactly. The requested strict sweep passes 21/21 negative mutations, 3/3 positive mutation controls, and 2/2 positive fixtures; all three independently reconstructed ROUND-9 probes fail closed at rule 7A; positive fixtures remain terminal rule 10; and every requested regression invariant is intact.

Exact verdict: **READY-INTEGRATE**.

No implementation, merge, PR, owner decision, executable-gate closure, production readiness, or production GO is claimed.
