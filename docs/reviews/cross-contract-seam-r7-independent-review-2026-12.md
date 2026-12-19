# Independent Review — Cross-Contract Seam ROUND-7

Date: 2026-12
Reviewer lane: independent, git-aware, docs-only/read-only
Evidence branch: `x/plan-cross-contract-seam-r1`
Evidence range: `b9c94785752b078b305f4da6d2fe146254d2ebbd..8ad55cad6f6d548ab652a259893d44ca06716f13`
Commits: `c823a6f27588ec0e917f97a0b7dddfe3a7ac248a`, `8ad55cad6f6d548ab652a259893d44ca06716f13`

## Verdict

**NEEDS-CHANGES**

ROUND-7 is substantial real progress. The fan-out schema cardinality is harmonized at 512, the positive reports now carry cryptographically real Ed25519 signatures, mutation normalization is complete enough to keep mutated evidence signed, `synthesizeUnionPairs` is byte-constructible, the intended 15/15 negative sweep plus 2/2 positive fixtures reproduce under the round-7 first-match precedence, and the R1-R6 regression positives remain intact.

The lane is still not ready to integrate as written. Three independent defects remain:

1. the ref-resolution machine contract is not literally satisfiable by the embedded refs, especially `policyRef`;
2. the artifacts still are not “full validation evidence” in the Lane-25 sense because trusted epoch/catalog validation and signing-transcript ceremony validation are absent; and
3. precedence/trace authority is not fully harmonized even though the intended precedence reproduces.

This is only a docs-contract integration verdict. It is not implementation acceptance, owner approval, executable XG-25 closure, or production readiness/GO.

## Mechanical method and exact hygiene

Evidence was re-executed from exact git objects with `git show <object>:<path>`; the checkout was not trusted as evidence for the lane under review. I extracted the fenced JSON objects from the committed blob, parsed them, re-canonicalized them as UTF-8 canonical JSON with sorted keys, no insignificant whitespace, raw printable non-ASCII bytes, and no trailing newline, and recomputed SHA-256. I independently implemented scratch oracles for inventory extraction, binding-index first-match derivation, replication-fixture mutation/normalization/validation, CAS replication/deadline vectors, and Lane-25 baseline digests. No implementation file was changed and no full `npm run verify` was run, per instruction.

Exact range hygiene:

- changed files: only `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md`
- diffstat: `1 file changed, 2177 insertions(+), 2138 deletions(-)`
- `git diff --check b9c9478...8ad55ca`: clean
- CAS contract blob `docs/ops/artifact-cas-retention-contract-2026-12.md` is byte-identical across the range: `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` at both endpoints
- Lane-25 runbook blob `docs/ops/signing-trust-custody-runbook-2026-12.md` is byte-identical across the range: `ef7c66f8f71c3177f8f8277178692c115004a736` at both endpoints

## Confirmed passes

### 1. Fan-out cardinality contradiction is corrected

The schema now says `conflicts:array<indexConflict,0,512>`. The derivation bounds candidates to 256, permits at most one conflict record per distinct digest value, and observes that each candidate contributes at most one trust-position digest and one storage-position digest. The resulting `2*256=512` upper bound is coherent. The prior 512-vs-2048 schema/derivation contradiction is gone.

Residual evidence note: I did not find a dedicated machine vector that constructs the 512 bound. That is weaker than the round-6 requested evidence shape, but the current arithmetic/schema harmonization itself is internally consistent.

### 2. POS-001/POS-002 canonical digests and Ed25519 signatures recompute exactly

Independent derivation from the public fixture seed string produced public-key fingerprint:

`5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06`

Recomputed results:

| fixture | canonical fixture bytes/digest | stripped report bytes/digest | protectedMetadataDigest | Ed25519 |
|---|---|---|---|---|
| POS-001 | 27312 / `9f91f7a6484b7e583677cf7869a2f347ff217cdc0da28bd8fb39423e31572716` | 8055 / `543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a` | `14b96afce7915ae71a2d3d594a9bc259d3f5314601509d8cecd2ee4c60791a62` | PASS, decoded 64-byte signature |
| POS-002 | 33599 / `ad889ab9b38657afc143b1b085508bb242234b9138cbb4564cf660ae2333fbf3` | 8053 / `418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909` | `30e578f95ff43f8b76c586dca09fb2cb46bebd54b32b79f6677ff5c8dca0097e` | PASS, decoded 64-byte signature |

For both fixtures, `reportDigest`, `canonicalPayloadHash`, the binding report ref, `protectedMetadataDigest`, and the exact Ed25519 preimage verification recompute correctly. The embedded CAS evidence digests match the binding refs: `8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999` for POS-001 and `c0bf9481fe770c4843124d0ad094c32cee88f12bb56f2944e726582baa50f2e8` for POS-002. Evidence-bundle canonical digest keys recompute exactly: 19/19 for POS-001 and 25/25 for POS-002.

This closes the narrow cryptographic-primitive part of XCSEAM-R6-02. It does not close the full-validation-evidence part; see XCSEAM-R7-02.

### 3. Intended sweep reproduces 15/15 + 2/2 after one explicit forgiveness

A strict literal run stops on both positive fixtures because `policyRef` lacks the schema identifier required by the lane's own leaf-proof sentence; that is XCSEAM-R7-01. When I deliberately made exactly one forgiveness — accept `policyRef` by digest even though it has no schema identifier — the intended sweep reproduced completely:

- positive fixtures: 2/2 `XCSEAM2_REPLICATION_BINDING_VALID`
- negative mutations: 15/15 expected verdicts exact
- descriptor canonical byte lengths/digests: all 15 match the published table
- NEG-004 now correctly reaches rule 7 `XCSEAM2_REPLICATION_COPY_MISMATCH` because row removal does not alter underlying scalar evidence

The independently reproduced classes were:

- `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH`: NEG-001
- `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH`: NEG-002, NEG-003, NEG-011
- `XCSEAM2_REPLICATION_COPY_MISMATCH`: NEG-004, NEG-007, NEG-008, NEG-012, NEG-015
- `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`: NEG-005, NEG-009, NEG-013
- `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE`: NEG-006
- `XCSEAM2_BINDING_SCHEMA_INVALID`: NEG-010
- `XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED`: NEG-014

The important precedence property passes: rule-5 positive-count recomputation used only underlying evidence copies; rows were never consulted before rule 7.

### 4. `synthesizeUnionPairs` is byte-constructible and normalization is complete

I constructed NEG-014 from the text without reviewer disambiguation. The construction is exact: `replicaDomainId == copyId == synth-%03d`; placement is CAS-only; rows are not added. Starting from three existing union pairs, synthesis adds `synth-001` through `synth-254` (254 copies), reaching final union cardinality 257. The synthesized template matches the text: `UNVERIFIED`, empty evidence arrays, `staleMarker=NONE`, `lagSequenceGap={"present":false}`, `lastVerifiedAtUtcMicros="0"`, `mediaState=UNKNOWN`, and artifact digest in `contentSha256`.

The five-step normalization chain recomputes cleanly after mutations:

1. recompute stripped report digest;
2. rebuild protected metadata with the new `canonicalPayloadHash` and recompute `protectedMetadataDigest`;
3. re-sign the exact preimage with the deterministic fixture key;
4. update `binding.trustVerificationReportRef` digest/contentId/byteSize;
5. update `binding.casReplicationEvidenceRef.sha256`.

For mutations intended to fail after rule 3, the normalized report/signature/ref chain itself passed recomputation. The negative outcomes therefore arose from replication semantics rather than accidental invalid signatures.

### 5. NEG-012/015 scalar consistency rederives as claimed

The domain-dedupe interpretation is internally consistent:

- NEG-012: offsite-a/copy-1 has `verification.result=fail`, but offsite-a/copy-2 remains positive. Positive trust domains remain `{offsite-a,offsite-b}`, count 2, equal to `verifiedIndependentCopyCount=2`; rule 3 passes and rule 7 catches positive asymmetry.
- NEG-015: offsite-a/copy-1 freshness is `2100-900=1200 > 1000`, but offsite-a/copy-2 remains fresh and positive. The same domain-dedupe count remains 2; rule 3 passes and rule 7 catches positive asymmetry.

This is coherent with independence being domain-scoped rather than raw-copy-counted.

### 6. R1-R6 regression positives remain intact

Independent regression results:

- ADV-006 inventory bytes decode to 679 bytes; SHA-256 is `4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026`. Extraction yields `1111...`, `2222...`, `3333...` while source refs are `1111...`, `2222...`, supporting `XCSEAM_BINDING_INDEX_INVALID`. Boundary probes passed for exact-64, byte-65 non-hex, 65-hex rejection, 63-hex rejection, uppercase rejection, and CRLF handling.
- ADV-007 remains a same-scope/same-epoch fork-rejection construction.
- Binding-index derivation reproduced ADV-001, ADV-002, ADV-003, ADV-004, ADV-005, and ADV-008 exactly. ADV-008 produces exactly one `TRUST_DIGEST_AMBIGUOUS` record with participants `1111...`, `2222...`, `3333...`; PAIR is suppressed.
- Lane-25 dual-identity baselines recompute exactly:
  - catalog stored 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330`; stripped 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118`
  - transcript stored 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2`; stripped 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105`
  - report stored 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6`; stripped 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1`
- Canonical raw-UTF-8 rule: coverage artifact canonicalizes to 8927 bytes / `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`; escaping printable non-ASCII yields 8987 bytes / `23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e`, confirming that raw UTF-8 is the operative rule.
- CAS replication/deadline oracle reproduced 10/10 vectors: NV-REP-001 through NV-REP-008, NV-DL-001, and NV-DL-002, including evidence-before-scalar precedence for NV-REP-007.
- Legal-hold/CAS evidence remains byte-identical because the CAS contract blob is unchanged across the range.
- `LANE25-R2-B10` remains honestly `BLOCKED` with zero closure evidence pointers and `verdictEvidence="NONE"`; the coverage artifact does not fabricate executable XG-25 closure.

## Numbered blockers

### XCSEAM-R7-01 — Ref resolution is not satisfiable exactly as written

Section 3.3A explicitly includes `policyRef` in the typed refs that must resolve through `evidenceBundle`, and states the leaf-proof validity rule: object `schemaVersion` must equal `ref schemaName`.

The embedded POS `policyRef` has only this shape:

```json
{"byteSize":175,"contentId":"sha256:01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394","digest":"01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394"}
```

It has neither `schemaName` nor `schemaRef`. The referenced bundle object does have `schemaVersion="replication-policy.v1"`, but there is no reference-side schema token to compare. In addition, trust-side refs that do carry a schema token use the field name `schemaRef`, while CAS-side refs use `schemaName`; the prose does not define this dual naming or the policy-ref exception.

Therefore a strict implementation of the published rule fails both positive fixtures before semantic validation. The published 2/2 positive result and the 15/15 sweep reproduce only after an undocumented forgiveness: accept missing schema identification on `policyRef` by digest alone.

Required fix: either add an exact schema field to `policyRef` and regenerate/reserialize/re-sign all dependent fixture refs/digests, or amend the ref-resolution rule to define separate digestRef/schemaRef shapes exactly. The rule and bytes must agree without reviewer disambiguation.

### XCSEAM-R7-02 — The fixtures still are not full Lane-25 validation evidence

ROUND-7 fixes the cryptographic signature primitive, but it does not construct full Lane-25 v2 validation evidence and does not downgrade the claim. The section still calls the fixtures “full validation evidence”.

Exact missing validation elements:

1. `signingTranscriptRef` is only shape-valid. POS-001 names `fixture-sign-transcript-pos001` with digest `d8e3354bfa269026efbe875b6df9df7b437e81381be6e25e2549dd6d52380bc1`, but that digest is not a key in `evidenceBundle` and no transcript object is embedded. Consequently Lane-25 §5.2C.4 rule 6 cannot be evaluated: transcript kind `sign-artifact`, digest/id equality, `xg25-signature-binding` step, expected==observed canonical payload digest, pass result, time containment, and signer participant binding.
2. No trusted custody catalog/epoch object is embedded for `fixture-epoch-1`. Lane-25 §5.2C.4 rules 4-5 require fingerprint recompute from the active trusted epoch and signing-time epoch validity. The lane explicitly excludes these checks.
3. The fixture key is derived from a public deterministic seed embedded in prose. That is adequate for a fixture signature-validity oracle, but it is self-attestation, not an independent trust anchor.
4. The leaf proof objects remain fixture-local minimal objects. Schema names such as `cas-verification-evidence.v1`, `cas-publish-proof.v1`, `cas-independence-proof.v1`, `trust-independence-proof.v1`, `replication-policy.v1`, and `replication-write-outcome-proof.v1` occur only in this seam document in the reviewed tree, not as upstream authoritative proof schemas. They can support a local correspondence oracle, not upstream full validation evidence.

The scoping would be exact if the artifact were explicitly downgraded to a fixture-local replication-correspondence oracle. Under the current “full validation evidence” wording, the omitted transcript and trust-anchor chain are a loophole: the strongest validation claims are true only because the validator declares them out of scope.

Required fix: either construct and resolve the complete Lane-25 v2 chain — trusted catalog/epoch, epoch validity, sign-artifact transcript, signature-binding step, and authoritative proof artifacts — or downgrade the claim throughout to fixture-local correspondence evidence and stop using it as full-validation closure. A valid Ed25519 signature alone is necessary but not sufficient.

### XCSEAM-R7-03 — Precedence authority is not fully harmonized, and exact trace reasons are false for NEG-009/NEG-013

The intended round-7 precedence reproduces the sweep, but the contract still carries the older incompatible scalar rule in section 3.3 rule 11: the validator computes positive counts from rows (`casPositiveCounted`/`trustPositiveCounted`) and classifies mismatch as quorum-semantics mismatch. Section 3.3A rule 5 now says positive-count recomputation is purely over underlying evidence and rows are never consulted before rule 7. These rules assign different outcomes to row corruption such as NEG-004; round-6 demonstrated exactly that ambiguity. Section 3.3A may be intended as sole machine precedence, but the document does not explicitly supersede or rewrite rule 11.

The published derivation trace also contradicts the machine mutations in two exact places:

- NEG-009 only appends a duplicate `(offsite-a,copy-1)` pair. It does not corrupt or remove any evidence ref; refs still resolve. The trace nevertheless says the reason is “evidence ref digest tidak resolve ke bundle object — resolution failure”. The correct reason is duplicate underlying copy pair.
- NEG-013 changes only offsite-b/copy-1 `staleMarker` to `UNKNOWN`. Offsite-a remains a positive CAS domain, so the recomputed positive domain count is 1, not zero. The trace says “UNKNOWN staleMarker zero positive”; that arithmetic is false even though the final class `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` is correct because stored `bytesAvailable` remains 2.

A contract whose oracle is defined by exact first-match reasons cannot simultaneously publish contradictory scalar authority and false exact traces.

Required fix: amend or explicitly supersede section 3.3 rule 11 so underlying-evidence recomputation is the single scalar authority, state how row-derived count invariants are reached only after row validation, and correct the NEG-009/NEG-013 trace text. Regenerate any affected oracle metadata if that text is machine-consumed.

## Residual determinations

- `signingTranscriptRef`: loophole under the current full-evidence claim; acceptable exact scoping only after explicit downgrade to a fixture-local correspondence oracle.
- Leaf proofs: fixture-local only; sufficient for correspondence precedence, not upstream evidence validity or production-shaped assurance.
- Real Ed25519 signature: cryptographically valid but intentionally non-trustworthy because the secret seed is public. This is acceptable for a fixture oracle only when represented as such.
- XG-25/LANE25-R2-B10: still honestly blocked. Nothing in this review closes executable XG-25, owner custody decisions, implementation dispatch, or production readiness.

## Final determination

ROUND-7 materially repairs the mechanical signature, normalization, synthesis, precedence-sweep, and regression issues. It does not yet close the integration contract because exact ref resolution is not satisfiable as written, the evidence remains fixture-local despite a full-validation claim, and precedence/trace authority is not fully harmonized.

Exact verdict: **NEEDS-CHANGES** with blockers `XCSEAM-R7-01` through `XCSEAM-R7-03`.

No implementation, merge, push, PR, owner decision, executable-gate closure, production readiness, or production GO is claimed.
