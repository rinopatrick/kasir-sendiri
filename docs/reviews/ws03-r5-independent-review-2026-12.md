# Independent review round-5 — WS-03 cross-design artifact registry — 2026-12

Tanggal review: 2026-12-18
Reviewer: independent git-aware read-only reviewer
Branch review: `x/review-r4-round5-independent`
Verdict: **NEEDS-CHANGES**

Verdict ini adalah penilaian integrasi documentation-only terhadap koreksi registry round-5. Ia **bukan** owner decision, **bukan** ratification, **bukan** implementation readiness, **bukan** production GO, dan **bukan** izin membuka Lane 28. Registry candidate tetap non-authoritative walaupun kelak verdict berubah menjadi READY-INTEGRATE.

## 1. Evidence base exact

Semantic evidence dinilai dari git object pada range wajib, bukan dari main worktree:

| item | exact object/value |
|---|---|
| branch under review | `x/plan-ws03-reconciliation-r5` |
| range | `b3a32e22a706732486b05e8845e257b1f37f24f1..2740b7a9e9a8d445e7d5df1993bea95955b8bbd8` |
| base commit | `b3a32e22a706732486b05e8845e257b1f37f24f1` |
| tip commit | `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8` |
| commit count | `1` |
| ancestry check | base adalah ancestor tip, exit `0` |
| provenance pin declared by candidate | `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30` on `integrate/keeper` |
| post-pin observation point declared by candidate | `368e4620494d6bd8267835f750bab9a21101720f` |

Blob evidence utama:

| label | file | base git blob | head git blob | sha256 over head blob bytes |
|---|---|---|---|---|
| `R5REG` | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` | `cff599f8e4149bc529e11d05ab824f02b25a5b94` | `90311bb9337e0528672ad9e64d0afcde4f0851ce27dc11d3086544b3276f9dc5` |
| `R5REC` | `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` | `466278f21789d64076e0dc8f921f899f2a12a74d` | `e2f9812cdd97a5b7f14f6d518b797303858bb150` | `c357566a6c8d5f52e131180189c1d62364a668dc6e2aa49e6daa7d4d17d1b169` |
| `R5SELF` | `docs/reviews/ws03-r4-amendment-review-2026-12.md` | `01baccbcefd1c208e5db05c5ff2f3babc00cb411` | `d65149525c46a43fa05a9bb41fa8537626e52d1e` | `245a75b496662e79e9cb73ddc4531d0156cb66f6d797ec5e45ae0017727d0542` |
| `R5LANE28` | `lane-prompts/post-migration/28-artifact-registry-implementation.md` | `b849e4efde0109577bfb6c1b3a58d2b17747ebcc` | `1f90bf3a14f6143e403ed3e4fa9cc5eca570b8b6` | `fc24d44093e24e64a9a518f3753fdd5f5666da3feedafb3556eb7ce9aba47f06` |
| `R4REV` | keeper `docs/reviews/ws03-r4-independent-review-2026-12.md` | n/a | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |

Context post-pin berikut dipakai hanya untuk menguji staleness/deferral boundary, bukan sebagai semantic base registry:

| context | exact object |
|---|---|
| WS-04 R2 independent review integrated before candidate observation point | merge `15ef7e7ef618e818c6f71f377dd547eb664f834c`; review commit `c770b9224b6f830913733819aba1312cacae6cfa`; review blob `517eba0750989c465093c7481aef42723137bc97`; sha256 blob `ecf90badd6f9fb54ad1347746d7aa9c05486e3a54bed579318ee131515e75bf1` |
| WS-01 round-4 contract integrated after candidate observation point | merge `4d643ce541ab5340df69f7029dce96977eaa572e` |
| WS-01 round-4 independent review integrated after candidate observation point | merge `047b4c6f347ef0daafd3ba53b3cb5f91b19e59d4`; review blob `7cc52520713711944ce473da3901a01e67187cb8`; sha256 blob `c03d63da4a15d67b8dae583ef38a4e7eaae5f1a4f736fa36dd85b928ea389362` |

Line references `R5REG:Lx-Ly` below refer to head blob `cff599f8e4149bc529e11d05ab824f02b25a5b94`.

## 2. Scope check, diffcheck, dan independent narrow verification

Exact scope output for the candidate range:

```text
M	docs/ops/cross-design-artifact-registry-v1-2026-12.md
M	docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md
M	docs/reviews/ws03-r4-amendment-review-2026-12.md
M	lane-prompts/post-migration/28-artifact-registry-implementation.md
```

`git diff --check b3a32e22a706732486b05e8845e257b1f37f24f1..2740b7a9e9a8d445e7d5df1993bea95955b8bbd8` exit `0`.

Saya tidak menjalankan full `npm run verify`, sesuai batas review. Verifikasi narrow independen:

1. JSON currency block Section 0A parse-valid.
2. Manifest berisi 21 dependency groups dan 49 unique document paths; tidak ada duplicate path.
3. Saya recompute sha256 over git blob bytes untuk seluruh 49 manifest entries terhadap pin `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30`: **49/49 byte-exact, 0 missing, 0 mismatch**.
4. Digest `R4REV` dalam post-pin observations cocok byte-exact dengan sha256 blob keeper review R4.
5. Saya recompute zero-row deviation digest formula `sha256(ascii("ws04-rehearsal-deviation-log-rows/v1") || 0x00)`; hasilnya memang `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`.
6. Historical `npm run verify` claims in `R5SELF` are treated strictly as lane-authored document claims, not independently reproduced here.

These positive checks are real. They do not close the semantic/machine-exactness defects below.

## 3. Ringkasan verdict

Round-5 is a substantial improvement over the R4 draft. The pin is explicitly non-authoritative, the digest manifest is much broader and byte-exact at its declared pin, ADV-06 is honestly downgraded, the exact-envelope transport decision is mostly precise, the XG-25 vocabulary is a serious candidate, and conditional deferral is at least visible in prose.

Verdict remains **NEEDS-CHANGES** because the correction is not yet machine-exact or circularity-free at the exact points where R4 required closure:

1. The new currency mechanism depends on `cross-design-artifact-registry-revalidation.v1`, but that artifact is not machine-decidable: its entry shape, family-effect shape, digest formulas, canonicalization, owner-proof validation, and evaluation rules are undefined.
2. Conditional/deferred rows are fail-closed in prose but not machine-exactly linked to artifact rows. The registry uses incompatible family namespaces and has no row-to-family mapping. A machine consumer can read a row as usable contract without being able to determine its normalization state.
3. XG-22 first-write proof still has dead/undefined wire fields and does not specify exact placement/schema for the new `proofPhase` discrimination.
4. WS-04 rows intentionally encode a transitional `dataClass` enum that the already-integrated WS-04 R2 independent review says is illegal; deviation-log representation is only a direction plus one formula, not a complete machine schema with golden vectors.
5. The deferral boundary is factually stale and in one place internally false at the candidate's own post-pin observation point: the WS-04 R2 independent review was already integrated into keeper before `368e4620494d6bd8267835f750bab9a21101720f`, yet the candidate says the WS-04 remediation independent review is still in flight.

Therefore the candidate must **not** replace the keeper working draft as a corrected authoritative-candidate draft yet. It may be kept as a non-authoritative progress artifact only.

## 4. Disposition of the six R4 blockers

### Blocker 1 — currency/invalidation and self-reference — **NOT CLOSED**

Correct progress:

- `provenancePin.role` is exact: `provenance-only-point-in-time-inspection-not-currency` (`R5REG:L29-L34`). This correctly answers the pin-vs-currency confusion at the text level.
- The trigger enum is versioned and includes digest mismatch, path missing, unverified dependency set, family semantic movement, conditional/deferred use, superseded/rejected registry, and absent revalidation (`R5REG:L162-L199`).
- The literal R4 self-invalidation loop is removed. Owner rejection or a newer ratified/superseding amendment can invalidate the candidate (`R5REG:L35-L39`).

Why closure fails:

1. `selfExemption` is keyed only to the mutable/prose identity `candidateRevision="r5"`, not a content-addressed digest of the registry candidate. `registryContentDigest` appears only as a required field name inside a future revalidation artifact (`R5REG:L134-L147`); no canonicalization or digest formula defines what bytes it covers.
2. `dependencySetDigest` likewise has no construction rule. It is impossible to determine whether it covers paths only, path+digest pairs, group ids, ordering, affected families, post-pin observations, or the registry's own identity.
3. The required `entries` and `familyEffects` fields have no object schema. There is no per-entry shape for current path/current digest/pinned digest/status, no cardinality/order rule, no unknown-field rule, and no rule binding entries to the 49-document manifest.
4. `acceptedAuthorityRefs` and `ownerDecisionRefs` are prose labels, not verifiable references. A machine cannot decide whether a revalidation artifact is owner-ratified, owner-dispositioned, or merely lane-authored.
5. The trigger `FAMILY_SEMANTIC_MOVEMENT_DECLARED` depends on a “valid revalidation artifact” (`R5REG:L179-L183`), but validity is exactly what is undefined. This makes the central invalidation path circular: currency is safe only if a valid revalidation exists, and validity is defined nowhere.
6. The mechanism cannot classify movement “solely by digest equality plus a valid revalidation artifact” (`R5REG:L123-L126`) if no such artifact can be machine-validated. Under its own unclassified-movement rule, authoritative use should fail closed; that is safe, but it means the registry is not a usable currency candidate.

Answer to focus (a): the self-exemption does not recreate the exact old loophole in prose, because supersession/rejection remains possible. But it is not machine-exact; revision identity and revalidation evidence are under-specified. Answer to focus (b): the pin is correctly declared non-authoritative, yet the separation is operationally incomplete because currency depends on the undefined revalidation oracle.

### Blocker 2 — digest/dependency coverage — **PARTIALLY CLOSED**

Correct progress:

- The original coverage gaps are materially addressed: semantic roots for archive boundary, copy-forward, federated reporting, lane prompts 18–27, owner-surface documents, amendment-chain documents, and post-pin audit observations are now represented (`R5REG:L207-L665`).
- Independent recompute confirms 49/49 entries are byte-exact at the declared pin, with no missing paths and no duplicates.
- The scope claim is explicitly not a complete program inventory (`R5REG:L40-L44`, `R5REG:L671-L672`), which is the honest narrowing permitted by R4.

Why closure is only partial:

1. `lane-dispatch-context` and `test-contract-context` are named in `affectedFamilies` (`R5REG:L511-L516`, `R5REG:L603-L608`) but are absent from `familyNormalizationStates` (`R5REG:L51-L122`). Conversely, `independent-negative-drill-report` has a normalization state but is never an affected family of any dependency group. The dependency graph is not referentially closed.
2. There is no machine-readable mapping from artifact matrix rows to `familyNormalizationStates.familyId`. For example, rows in sections 2.5/2.6/2.7 are only associated by prose headings. A consumer requesting artifact schema `ws04-rehearsal-run-manifest.v1` or `kasir-sendiri.artifact-custody-event.v1` cannot derive which currency family state applies without hard-coded interpretation.
3. The WS-01 dependency groups affect only `ws01-owner-correction-wire` (`R5REG:L310-L335`), while the WS-01-dependent cost reconstruction proof row remains in the broader pre-existing/copy-forward surface (`R5REG:L762-L771`). The grouping does not encode that cross-artifact semantic dependency exactly.
4. The post-pin observation set is explicitly probe-only, so it does not solve newly added superseding documents. That would be acceptable only if the revalidation artifact were exact; it is not.

Answer to focus (d): the 21-group/49-document expansion is real and digest-accurate, but it is not a consistent machine dependency model.

### Blocker 3 — ADV-06 false closure — **CLOSED**

This blocker is closed as an honesty/fail-closed correction, not as retention implementation.

The registry now states explicitly that the matrix lacks retention class, lifecycle state, and dependency-order rank, that `HOUT` is not a retention contract, and that consumers needing those dimensions must STOP (`R5REG:L739-L740`). Section 2.8 names `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE`, defines the missing dimensions, and prohibits claiming ADV-06 closed-by-contract until the gate output exists (`R5REG:L930-L931`). This removes the prior checklist theater.

### Blocker 4 — XG-22 envelope and first-write lifecycle — **PARTIALLY CLOSED / still not integration-exact**

Correct progress:

- The detached-envelope decision is clear: embedded payload, inline rows, row-stream representation, wrapper-digest substitution, and incorrect `payloadBytes` are invalid (`R5REG:L850-L851`).
- `payloadBytes` as a decimal string byte count of canonical uncompressed payload is exact and useful.
- The two-phase conceptual model is faithful to upstream XG-22. Upstream requires first-write rehearsal/proof fixture pass before production activation, so an activation artifact referencing `activation-rehearsal-proof` is not inherently wrong. The candidate correctly says rehearsal proof never satisfies production closure and there is no auto-promotion (`R5REG:L852-L860`).

Why closure remains incomplete:

1. `productionIncarnationRef` is a dead field reference. It does not occur anywhere in the pinned XG-22 upstream design/review/lane prompt; upstream uses `snapshotOrIncarnationRef` in the common payload fields. The candidate neither maps nor renames that field exactly.
2. `proofPhase` is required, but the candidate never states its exact property path in the payload or envelope, its schema type beyond the enum, unknown-field compatibility, or whether it is a critical payload field covered by `payloadSha256`.
3. The activation artifact merely says it binds “first-write proof” (`R5REG:L846-L847`). It does not define exact reference fields such as proof content id/digest/schema/proofPhase, so a machine cannot verify that activation binds only `activation-rehearsal-proof` rather than a proof object with an absent or spoofed phase.
4. `evidenceClass` is introduced in the proofPhase table (`R5REG:L854-L858`), but the exact-lineage upstream payload set does not define `evidenceClass`; the registry does not reconcile whether exact federation payloads use the generic registry envelope, the exact detached envelope, or both. This is material because the family is marked `contract-exact-candidate`.
5. No golden positive/negative vectors exist yet for embedded-payload rejection, payload byte-count mismatch, proofPhase absent/unknown, rehearsal-as-production promotion, or activation binding the wrong proof phase. Section 7 only lists required future vectors (`R5REG:L984-L986`).

Answer to focus (e): activation evidence may indeed reference rehearsal proof without production proof because that is what the upstream activation barrier requires before production activation. It must never count as production first-write/closure. The conceptual lifecycle is right; the wire representation is still not exact enough to close the blocker.

### Blocker 5 — XG-25 `family/kind/role` dead-end — **PARTIALLY CLOSED**

Correct progress:

- `custody-artifact-vocabulary.v1` supplies a closed 12-family enum, byte-equality rules for `kind`/`role`, the signing-key exception, packet composition by ordered artifact refs, prefix separation between `contentId` and `contentDigest`, and fail-closed treatment of unknown values (`R5REG:L877-L885`).
- The four custody rows are explicitly labelled conditional-deferred rather than normalized exact-final (`R5REG:L863-L868`). This follows the alternative correction path permitted by R4.

Why closure is only partial:

1. The vocabulary family names do not byte-match the currency family ids. Example: vocabulary uses `exact-federation`, `signing-trust-custody`, `ws01-owner-correction`, and `ws04-rehearsal` (`R5REG:L879-L880`), while currency uses `xg22-exact-federation`, `xg25-signing-trust-custody`, `ws01-owner-correction-wire`, and `ws04-rehearsal-exact-artifacts` (`R5REG:L57-L84`). No mapping table joins these namespaces.
2. `role` is supposed to byte-match an `artifactRole` row (`R5REG:L881-L882`), but artifact roles exist only inside a prose matrix column that combines role, HIN/HOUT, filename, and media shorthand. There is no separate machine-readable artifact-role vocabulary or row id.
3. `native-domain-evidence` is admitted only when a native domain contract has exact `schemaRef` and machine-readable role, but the registry does not inventory those native mappings. The dead-end is narrowed, not closed.
4. The prose says conditional rows fail closed, but the machine consumer cannot reliably connect a custody artifact row to the correct normalization state because of the namespace mismatch above. Thus the deferral is human-readable, not machine-complete.

Answer to focus (c) as applied to XG-25: a careful human reader should fail closed; a machine consumer is not given enough exact structure to prove it will.

### Blocker 6 — WS-04 taxonomy and deviation-log representation — **NOT CLOSED**

Correct progress:

- `artifactPurpose` is correctly treated as authoritative for WS-04 rows, and `rehearsal-evidence` is correctly denied any mapping into generic `readiness` (`R5REG:L904-L908`). Legacy consumers that do not understand `artifactPurpose` fail closed.
- The object-with-rows representation decision is at least directionally exact: canonical ordering, row-count binding, JSONL rejection, absent-log rejection, and zero-row digest are specified (`R5REG:L916-L917`). The zero-row digest constant is arithmetically correct.
- The rows are explicitly not production evidence and rehearsal-as-production promotion is forbidden (`R5REG:L918-L919`).

Why closure fails:

1. The candidate intentionally standardizes a transitional `dataClass` enum containing `production-copy-pure` and `controlled-write-diagnostic` (`R5REG:L907-L908`) while simultaneously acknowledging that WS-04 remediation R2 rejects those literals. The integrated WS-04 R2 independent review confirms the rejection and itself is NEEDS-CHANGES with seven blockers. A knowingly transitional, upstream-rejected enum is not the “final enum” required by R4.
2. The deviation-log decision is not a complete wire schema. Required root fields are listed, but row object canonical shape, required/nullable field set, unknown-field rule, integer/string types, timestamp format, digest reference types, canonical row byte construction, and actual golden vectors are absent. “Golden-vector direction” is not a golden vector.
3. The WS-04 rows remain conditional-deferred, which is safe in intent, but they cannot be consumed as exact candidates. Therefore the original blocker — inexact WS-04 rows — is not closed; it is only visibly deferred.
4. The deferral boundary itself is inaccurate; see new blocker R5-03.

## 5. New blockers introduced or exposed by round-5

### R5-01 — Conditional/deferred state is not machine-linked to artifact rows; family namespaces are inconsistent — **critical**

Evidence:

- `familyNormalizationStates` contains ten ids (`R5REG:L51-L122`).
- Custody vocabulary uses different family labels (`R5REG:L879-L880`).
- Dependency groups use two additional pseudo-families (`lane-dispatch-context`, `test-contract-context`) with no normalization state (`R5REG:L511-L516`, `R5REG:L603-L608`), while `independent-negative-drill-report` has a state but no dependency-group edge (`R5REG:L115-L121`).
- Artifact matrix rows have no `familyId`, `normalizationState`, or machine-stable row identifier columns (`R5REG:L735-L739`).

Consequence: the most important new safety property — conditional/deferred families fail closed — is not machine-enforceable from the registry artifact itself. This must be fixed before any machine-generated Lane 28 descendant can safely consume the candidate.

### R5-02 — `cross-design-artifact-registry-revalidation.v1` is an undefined oracle — **critical**

Evidence:

- Required fields are only a flat list (`R5REG:L134-L147`).
- No schema version field spelling/canonicalization/media type/digest formula/unknown-field rule/cardinality/ordering/owner-signature or decision-reference validation is defined.
- No golden positive/negative revalidation vectors are specified.
- Yet consumer rules require verifying this artifact before authoritative use (`R5REG:L205-L206`, `R5REG:L669-L671`).

Consequence: round-5 replaces the old ambiguous currency prose with a new artifact dependency whose validity cannot be machine-decided. This is the central circularity defect and prevents READY-INTEGRATE even though the pin/provenance separation is conceptually correct.

### R5-03 — Moving-upstream deferral boundary is stale and partly false — **high**

Evidence:

- Candidate declares post-pin observation at keeper `368e4620494d6bd8267835f750bab9a21101720f` (`R5REG:L617-L620`).
- That commit's parent chain already contains merge `15ef7e7ef618e818c6f71f377dd547eb664f834c`, which integrated WS-04 R2 independent review blob `517eba0750989c465093c7481aef42723137bc97` with verdict NEEDS-CHANGES. Nevertheless the candidate says “ws04 remediation independent review still in flight” (`R5REG:L78-L84`). That statement is false at the candidate's own observation point.
- WS-01 round-4 was later integrated through `4d643ce541ab5340df69f7029dce96977eaa572e` and its independent READY-INTEGRATE review through `047b4c6f347ef0daafd3ba53b3cb5f91b19e59d4`. The integrated semantics include `effectiveQtyUnits`, three-state quantity, and exact-existing precedence. The R5 candidate still describes round-4 as “in flight” (`R5REG:L71-L75`) and its WS-01 row note still describes only the older round-3 correction as pending (`R5REG:L769-L772`).
- Current moving states are also more advanced than the prose implies: CAS R2 review is integrated and CAS round-3 correction is active; owner surface round-2 correction exists and re-review is open; trust R3 and WS-04 R3 reviews are still moving. Exact current integration state therefore cannot be represented by the candidate's stale dependency prose.

Consequence: the candidate is not reconciled to current keeper state. Because revalidation is itself undefined (R5-02), integrating this candidate now would freeze stale upstream status into a document that consumers may treat as current coordination state.

### R5-04 — XG-22 is marked `contract-exact-candidate` without exact transitive dependency treatment — **medium**

Evidence:

- `xg22-exact-federation` has `blockingDependencies: []` (`R5REG:L57-L61`).
- Yet migration input binding explicitly includes trust/custody evidence among upstream refs (`R5REG:L841-L843`), while the custody family is conditional-deferred. Section 2.8 also acknowledges hard gates outside the registry (`R5REG:L926-L930`).

This may be defensible if trust/custody refs are intended as opaque digest refs only, but the registry does not say that. If their schemas must be validated, XG-22 cannot be contract-exact while XG-25 is deferred. The dependency boundary must be made explicit one way or the other.

## 6. Answers to the requested adversarial focus areas

| focus | answer |
|---|---|
| (a) self-exemption loophole | Not the old literal loophole, but not machine-closed. Owner rejection/supersession exists in prose, yet exact candidate identity and revalidation validity are undefined. |
| (b) pin-vs-currency separation | Textually correct: pin is provenance-only, not currency. Operationally incomplete because currency depends on undefined revalidation artifact. |
| (c) conditional-deferred fail-closed readability | Human-readable yes; machine-readable no. Namespace and row mapping defects mean a machine consumer cannot reliably derive row state. |
| (d) 21 dependency groups | 21 groups/49 unique paths are present and byte-exact at pin. Grouping is nevertheless referentially inconsistent and semantically incomplete as a machine dependency graph. |
| (e) XG-22 proofPhase | Conceptually correct: activation may bind rehearsal proof before production activation and must not use it as production closure. Wire schema is still ambiguous and contains dead/undefined fields. |
| (f) moving upstream | Not reconciled. WS-01 round-4 is already integrated and is not reflected; WS-04 deferral text is false at the candidate's own observation point; CAS/owner/trust boundaries are stale or incomplete. |
| (g) dead refs/internal contradictions/false precision | `productionIncarnationRef` is dead against pinned upstream; family ids conflict across namespaces; zero-row digest precision is correct; lane digest claims are accurate. |
| (h) may replace keeper working draft? | **No.** Keep it only as non-authoritative progress evidence until the correction order below is executed and independently re-reviewed. |

## 7. Correct parts that must not be regressed

1. Explicit `amendment-candidate-not-authoritative` authority state and non-authority rule.
2. Provenance pin labelled as point-in-time inspection, not freshness/currency proof.
3. Scoped-expanded dependency manifest; 49/49 byte-exact verification at the declared pin.
4. Honest ADV-06 downgrade and named retention/lifecycle/dependency-order gate.
5. Detached exact-envelope direction and decimal-string `payloadBytes` byte-count rule.
6. No-auto-promotion rule for rehearsal/fixture evidence.
7. Custody vocabulary direction: closed family enum, byte-equal kind/role, signing-key exception, packet composition, and unknown-value fail-closed intent.
8. WS-04 `artifactPurpose` separation, especially the refusal to map `rehearsal-evidence` into generic readiness.
9. Object-with-rows deviation-log direction, canonical ordering requirement, absent-log fail-closed rule, and correct zero-row digest constant.
10. Lane 28 remains hard-blocked pending owner ratification/independent closure; the lane prompt was not used to smuggle implementation authorization.

## 8. Required correction order before a new READY-INTEGRATE review

1. **Define the registry row/family machine model first.** Add stable row ids or artifact-schema keys, exact `familyId`, exact `normalizationState`, and a versioned mapping between registry currency families and custody vocabulary families. Remove or formalize pseudo-families such as `lane-dispatch-context` and `test-contract-context`; connect `independent-negative-drill-report` or remove its unused state.
2. **Fully specify `cross-design-artifact-registry-revalidation.v1`.** Define canonicalization, exact field schema, entries object shape, familyEffects object shape, ordering/cardinality/unknown fields, `registryContentDigest` and `dependencySetDigest` formulas, owner/ratifier reference validation, witness rules, decision semantics, and positive/negative golden vectors. Without this, do not claim currency closure.
3. **Reconcile current keeper state.** Refresh the pin or write a valid revalidation against current keeper. Explicitly incorporate WS-01 round-4 `effectiveQtyUnits`/three-state quantity/exact-existing precedence, WS-04 R2 review integration and R3 correction state, CAS R2 review/R3 correction state, owner surface round-2 state, and trust R3 state. Correct the false WS-04 “review still in flight” statement.
4. **Finish XG-22 wire exactness.** Replace or map `productionIncarnationRef` to the exact upstream field model; define `proofPhase` property path/type/criticality; define activation proof reference fields and phase discrimination; reconcile generic `evidenceClass` with exact federation payload/envelope; state whether trust/custody refs are opaque digest refs or schema-validated artifacts; add golden vectors.
5. **Resolve XG-25 machine vocabulary completely.** Provide a versioned role vocabulary or machine-generated row table, exact native `schemaRef` mappings where used, and byte-exact mapping to the normalized row/family model. Keep rows conditional until trust remediation and owner disposition actually settle.
6. **Do not standardize the rejected transitional WS-04 enum.** Either adopt the current remediation taxonomy after it is integrated/ratified, or remove the enum decision and leave WS-04 rows explicitly blocked. Complete the deviation-log wire schema with exact row object fields, canonical row-byte construction, unknown/nullability rules, and real golden vectors.
7. **Reconcile cross-lane schema naming exposed by CAS review.** Disposition `copyforward-row-partition-manifest.v1(.jsonl)` versus summary+rows pair, `movement-cost-reconstruction-proof.v1` versus `ws01-cost-reconstruction-proof.v1`, and control-export overlap. State adopt/rename/storage-local/requires-central-amendment per conflict.
8. **Re-run the narrow mechanical checks and update the self-review honestly.** JSON parse, full digest recompute at the new pin or revalidation point, exact file-scope check, and `git diff --check`. Do not use historical full verify passes as evidence for the corrected docs.
9. **Only then request a fresh independent review.** The next review should first test machine consumption of a conditional-deferred row and an XG-22 activation/proof reference end-to-end; if either cannot be resolved without prose judgement, the correction is still not closed.

## 9. Final boundary

This review does not implement the corrections, does not edit the registry, does not push or merge, does not open Lane 28, does not decide owner questions, and does not authorize production. Its sole deliverable is this committed documentation review on `x/review-r4-round5-independent`.
