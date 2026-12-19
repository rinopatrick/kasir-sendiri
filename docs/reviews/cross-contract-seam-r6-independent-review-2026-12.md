# Independent Review — Cross-Contract Seam ROUND-6

Date: 2026-12
Reviewer lane: independent, git-aware, docs-only/read-only
Evidence branch: `x/plan-cross-contract-seam-r1`
Evidence range: `4aae0b9e7dfb9a9ec5c15e5df250f60f9c910037..b9c94785752b078b305f4da6d2fe146254d2ebbd`
Commits: `7599d4a2731cba8a0a4e25e1f8ffdff187d9e711`, `b9c94785752b078b305f4da6d2fe146254d2ebbd`

## Verdict

**NEEDS-CHANGES**

ROUND-6 materially improves the inventory scan grammar and first-match derivation rule, and the R1-R5 regression positives remain intact. The central closure claim is nevertheless still false: the v3 fixtures are not full validation evidence, the claimed 15/15 mutation sweep does not reproduce under the document's own precedence, and the corrected fan-out arithmetic contradicts the schema cardinality still present in the same contract.

This is only a docs-contract integration verdict. It is not implementation acceptance, owner approval, executable XG-25 closure, or production readiness/GO.

## Mechanical method and hygiene

Evidence was re-executed from exact git objects with `git show <object>:<path>`. Embedded base64/JSON was decoded, re-canonicalized as UTF-8 canonical JSON, and SHA-256 recomputed. I independently implemented mini-oracles for inventory extraction, binding-index derivation, replication validation/mutation replay, CAS NV-REP negative vectors, and Lane-25 strip/root digest regression. No implementation was changed; no full `npm verify` was run.

Exact range hygiene:

- changed files: only `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md`
- diffstat: `1 file changed, 1570 insertions(+), 333 deletions(-)`
- `git diff --check 4aae0b9...b9c9478`: clean
- `docs/ops/artifact-cas-retention-contract-2026-12.md` and `docs/ops/signing-trust-custody-runbook-2026-12.md`: byte-identical across the range

Scope note: the range modifies one file, not literally two. I treated “scope exactly dua file” as “no scope creep outside the two authoritative docs lanes”; under that reading it passes. If the requirement meant exactly two files had to be modified in this range, the evidence does not meet that literal wording.

## Confirmed passes

### 1. Byte-level inventory extraction passes

The section-1.9 grammar is byte-level: LF split, trailing CR strip, row regex `^\| (40|41|43|44) \|`, contiguous token `kasir-sendiri.trust-cas-identity-binding.v1@sha256:`, exactly 64 lowercase hex bytes, byte 65 not lowercase hex, malformed occurrence gives no partial extraction, valid occurrences collected as a set.

Independent replay of ADV-006v2:

- decoded `inventoryBytesBase64`: 679 bytes
- decoded sha256: `4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026`, exactly matching `inventoryDocumentSha256`
- extracted refs exactly `1111...`, `2222...`, `3333...`
- `sourceBindingRefs` exactly `1111...`, `2222...`; set mismatch therefore supports `XCSEAM2_BINDING_INDEX_INVALID`/inventory-mismatch expectation
- rows 40/41/43 carry typed refs; row 44 does not

Boundary probes passed: byte-65 non-hex extracts; 65+ continuous hex does not; exactly 64 at EOF extracts; 63 does not; uppercase does not; CRLF extracts after CR stripping; non-target rows do not extract; malformed material followed by a valid token extracts only the valid token. The actual pinned CAS inventory rows 40/41/43/44 contain zero typed refs, preserving the honest empty/unevaluated posture.

### 2. First-match derivation passes

I independently replayed semantic-tuple dedupe and first-match suppression `NAMESPACE_COLLISION -> TRUST_DIGEST_AMBIGUOUS -> STORAGE_DIGEST_AMBIGUOUS -> PAIR_INCOHERENT`. All fixture canonical digests and core derived outcomes matched:

- ADV-001 1269 / `222f36982b1bf4732036d34265ee7dd347d22afeec59a2fe0e86bb30dfe16fb6` — PASS
- ADV-002 1230 / `f3d717e9847ebab70d75159464d5e0e1dbe0fc7e9c819d644668aef303b346fc` — PASS
- ADV-003 801 / `484d766f18f4962f458b10ad694b1bda09b50ca96cf82aa5284e3adc8ebe30de` — PASS
- ADV-004 1237 / `650919bd52449328445e593bef902d5668a7b9072d531fd7655f30bdc6d124ca` — PASS
- ADV-005 230 / `7dc7868414489799b093266d4babb9c6d5b15cc3382921817a9a6bf23dd05aa5` — PASS
- ADV-008 1822 / `30f6c8261a2b8a78fa80a13c33bfb1788e8859ed065c28174da33851d07f66b3` — PASS

ADV-008 is the important overlap case: raw TRUST and PAIR both fire, and the result is exactly one `TRUST_DIGEST_AMBIGUOUS` record on `aaaa...` with participants `1111...`, `2222...`, `3333...`; PAIR is suppressed. The compressed `(N,T,S,P)` truth table is deterministic because `x` is don't-care and evaluation stops at first match.

### 3. Narrow fixture-local canonical/reference checks pass

- POS-001 re-canonicalizes to 27045 bytes / `5a69d0f9ac1de7a643aca092a9322a853ba2ebfba3ac37b4ae362f82198f509f`.
- POS-002 re-canonicalizes to 33332 bytes / `6586d465939897d18baaee5565dc5769e186483a9cef349cd444d7beb5ffea44`.
- POS-001 stripped report: 8055 / `543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a`; matches `reportDigest`, report ref, and `signature.canonicalPayloadHash`.
- POS-002 stripped report: 8053 / `418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909`; same exact matches.
- `casReplicationEvidenceRef.sha256` matches canonical embedded CAS evidence: POS-001 `8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999`; POS-002 `c0bf9481fe770c4843124d0ad094c32cee88f12bb56f2944e726582baa50f2e8`.
- Traversed evidence-bundle keys matched canonical embedded object digests; sampled byte sizes/content IDs recomputed exactly.
- All 15 negative mutation descriptors re-canonicalize to their documented descriptor lengths/digests. This is descriptor byte-exactness only, not outcome validation.

### 4. R1-R5 regression positives pass

Dual-identity canonical/strip values recompute exactly:

- catalog 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330`; stripped 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118`
- transcript 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2`; stripped 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105`
- report 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6`; stripped 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1`

Other regression results:

- R4-01 coverage artifact: 8927 bytes / `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f` — remains closed.
- CAS replication/deadline negative-vector oracle replay: 10/10 exact, including NV-REP-001..008.
- Legal-hold evidence is byte-identical because the CAS contract file is unchanged across the range.
- `LANE25-R2-B10` remains honestly `BLOCKED`, with empty closure evidence and `verdictEvidence="NONE"`; XG-25 executable closure is not fake-claimed.

## Numbered blockers

### XCSEAM-R6-01 — Fan-out correction contradicts the schema: 512 vs 2048

ROUND-6 prose now says first-match precedence permits at most one conflict record per distinct digest value; 256 candidates contribute at most 512 distinct digest positions; therefore the provable upper bound and schema allowance are `array<indexConflict,0,512>`.

The actual schema line still says:

```text
conflicts:array<indexConflict,0,2048>
```

This is an authoritative-shape contradiction, not a cosmetic prose difference. The old fan-out objection is not closed until the object grammar and derivation text agree and a machine vector proves the harmonized bound.

Required fix: update the schema cardinality or explicitly redefine the authoritative relation, regenerate dependent shape text, and add an exact vector for the bound.

### XCSEAM-R6-02 — POS-001/POS-002 are not full Lane-25 validation evidence; the report signature is invalid

Both embedded reports use the same syntactically invalid signature posture:

```json
{
  "algorithm": "Ed25519",
  "domainLabel": "kasir-sendiri-evidence",
  "signatureBase64": "AA==",
  "signingTranscriptRef": null,
  "protectedMetadataDigest": "1111111111111111111111111111111111111111111111111111111111111111"
}
```

Exact failures:

1. `AA==` is four base64 characters and decodes to one byte, not the required canonical 88-character base64 encoding of a 64-byte Ed25519 signature.
2. The domain label is not `kasir-sendiri/signing-trust-custody/verification-report/v2`.
3. A non-transcript root requires a non-null signing transcript ref; this report has null.
4. Protected metadata digest does not recompute. Independent recomputation gives POS-001 `f6cd3fd91bd094b477df027f871c8fe0d65cdb0488967c13f7c9d222ae394216` and POS-002 `bf4bef1f56c7c6afaf7827130fb5bc2b62478ee75d3ed875f591e19fabce4540`, neither equal to `1111...`.
5. No valid Ed25519 preimage/signature verification evidence exists.

Lane-25 explicitly says final evidence with invalid/missing signature is invalid even in fixture environments. Therefore these reports cannot be full grammar-5.2D.2/full-validation evidence.

The disclosed leaf-proof scoping is machine-readable but not an acceptable cure. The leaf objects are minimal fixture-local `{artifactContentId, objectId, schemaVersion, status}` objects; their schema names occur essentially only in the seam document, not as upstream authoritative proof schemas. They can support a fixture-local correspondence oracle, not the stronger claim of full validation evidence.

Required fix: either construct real Lane-25 v2 signed evidence or downgrade the claim explicitly to fixture-local correspondence evidence and stop using it as closure for XCSEAM-R5-02.

### XCSEAM-R6-03 — The claimed 15/15 negative sweep does not reproduce under the stated precedence

I implemented a forgiving lane-scoped validator that intentionally did **not** enforce the invalid signature or full trust-domain validation already counted in XCSEAM-R6-02. It did enforce the seam document's own precedence: binding schema, artifact identity, underlying digest/ref/CAS aggregate consistency, non-claimable state, scalar/domain semantics, cardinality, then copy mismatch.

Result: POS-001 and POS-002 valid; negative mutations **13/15**, not 15/15. The two conservative failures are:

| vector | independent outcome | claimed outcome | exact reason |
|---|---|---|---|
| NEG-004 | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | removing one row leaves row-derived positive domain count 1 while scalar count remains 2; scalar/domain semantics precedes copy comparison |
| NEG-007 | `XCSEAM2_BINDING_SCHEMA_INVALID` | `XCSEAM2_REPLICATION_COPY_MISMATCH` | trust side is marked `ABSENT` but `trustRecomputedContentDigest.present=true` remains, violating the explicit absent-side invariant before copy comparison |

The other 13 negative vectors reproduced. That partial pass does not support the published total sweep claim. Either the embedded mutations or the precedence/expected outcomes must be corrected.

### XCSEAM-R6-04 — `synthesizeUnionPairs` is not byte-constructible and digest normalization is incomplete

`synthesizeUnionPairs` says to add pair `synth-%03d` until union cardinality is reached, but a pair is `(replicaDomainId,copyId)`. The text never says whether the formatted string is the domain, the copy id, both, or how the missing coordinate is derived. Multiple byte-distinct constructions satisfy the prose. I could execute NEG-014 only by choosing a disambiguation as reviewer; cardinality is robust, bytes are not.

Digest normalization also updates only the stripped report digest/`canonicalPayloadHash`, `trustVerificationReportRef`, and `casReplicationEvidenceRef.sha256`. It does not recompute `protectedMetadataDigest` even though `canonicalPayloadHash` is inside protected metadata, and it does not re-sign the report. Under Lane-25, metadata changes make the signature invalid. Thus even a perfectly normalized mutation remains cryptographically invalid as full trust evidence.

Required fix: specify exact coordinate construction and complete normalization, including protected metadata recomputation and valid re-signing or an explicit unsigned-fixture mode that is not called full validation evidence.

### XCSEAM-R6-05 — Trust-report internal consistency and legacy vector expectations remain contradictory

The replication contract says the report must be valid under trust verification proper. Lane-25 says `verifiedIndependentCopyCount` counts only pass, fresh, independent, non-replay copy proofs.

- NEG-012 changes one verification result to fail but leaves `verifiedIndependentCopyCount=2`.
- NEG-015 makes freshness `2100-900=1200 > 1000` but leaves the same scalar.

Under trust-proper internal validation these are inconsistent report evidence and should hit `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` before copy comparison. The v3 descriptors instead expect `XCSEAM2_REPLICATION_COPY_MISMATCH`. The claimed class can be reproduced only by deliberately excluding trust-report internal validation — confirming that the residual scoping hole determines outcomes rather than merely narrowing irrelevant proof details.

The legacy table also remains unreconciled. For example, table NEG-005 says CAS `staleMarker=FORKED/UNKNOWN` counted as trust `AVAILABLE` yields `XCSEAM2_REPLICATION_COPY_MISMATCH`; v3 NEG-005 expects `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`. There is no machine-exact narrowing or supersession rule for the same vector ID. Similar contradiction persists around NEG-004/NEG-007 because the v3 mutations do not hit the legacy expected classes under precedence.

Required fix: define one authoritative validation order including trust-report internal consistency, amend vectors/expectations, and explicitly supersede or narrow every legacy row whose same ID now has a different exact outcome. If trust-domain validation remains out of scope, do not claim full validation evidence or a complete 15/15 sweep.

## Final determination

ROUND-6 is genuine progress but not closure. Extraction grammar and first-match derivation are substantially repaired; regressions are intact. Nevertheless the fan-out schema conflict and XCSEAM-R5-02 class of fixture/validation defects remain open in exact mechanical form.

Exact verdict: **NEEDS-CHANGES** with blockers `XCSEAM-R6-01` through `XCSEAM-R6-05`.

No implementation, merge, push, PR, owner decision, executable-gate closure, production readiness, or production GO is claimed.
