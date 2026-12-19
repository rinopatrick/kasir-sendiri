# WS-04 remediation round-19 independent review — 2026-12

## 0. Verdict exact

**NEEDS-CHANGES**

Round-19 membuat kemajuan nyata: intermediate state observation-signed/attestation-unsigned sekarang mempunyai representasi nullability literal (`L16`/`L17`), terminology embedded observation signature versus detached attestation signature sudah dipisah, dan matrix literal memang berisi 24 row unik atas Cartesian product yang diminta. Namun remediation belum machine-exact pada dua hal substantif:

1. evaluation point lifecycle tidak machine-decidable/provable dari evidence closure — khususnya ordering pada `abortTimestampUtc`, detached attestation signing boundary, dan terminal evidence cutoff; dan
2. klaim exactly-one matrix tidak total/eksklusif untuk multiplicity evidence yang secara eksplisit mungkin ditolak validator (duplicate observation evidence dan multiple/conflicting abort records).

Karena itu blocker R18 **belum closed mechanical**. Verdict ini bukan production GO, bukan owner decision, bukan dispatch authorization, bukan merge/integrate decision, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

Review ini dilakukan read-only dari git objects, bukan dari klaim lane.

| Item | Exact value |
|---|---|
| reviewed branch | `x/plan-ws04-rehearsal-remediation-r2` |
| branch pin at review | `fe0d0a86dc35756f7c2b328f28697035a577b610` |
| final tree | `5799a552b2ee138ea51da8986b0fe578cc1eccc9` |
| evidence range | `f1d885c6c3c0c865651c51c8c373e00152731d6b..fe0d0a86dc35756f7c2b328f28697035a577b610` |
| base tree | `a50e04dafcf43dfad5340c7b598bb079ea0c8ec9` |
| final design blob | `c3ee5da45f8849413606b35cb0510ded54da9b89` |
| final closure/contract blob | `af56f6d03269d9f640263e05122531fc042d7f5d` |

Commits in range:

| Commit | Tree | Subject |
|---|---|---|
| `dd46c1ae3b296683ce80b433a9036b536711fd34` | `6ef5fa9291ec71b06222585c01602178e467cdc8` | Close witness abort lifecycle matrix |
| `510e5eff6adef3f90a2f501a7b9d341df9766655` | `5968784cdc7d820b625c183920544f392d63a4ec` | Propagate round-19 lifecycle correction honestly |
| `e87e37e0c2332bcce94910e422fe1b04589ee633` | `78faf17b78b23af3e7d117ebeb100925c0930e92` | Record round-19 verification and terminology cleanup |
| `fe0d0a86dc35756f7c2b328f28697035a577b610` | `5799a552b2ee138ea51da8986b0fe578cc1eccc9` | Pin lifecycle matrix review vocabulary |

Exact file scope in range, verified by `git diff --name-only`:

1. `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`
2. `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md`

No implementation file, manifest, lockfile, script, package file, or non-lane file appears in the range. `git diff --check` over the range exits 0.

Input blocker R18 was re-read from review object `9c73d590904b7dcd116f0a9578cde455b81e2560:docs/reviews/ws04-remediation-r18-independent-review-2026-12.md`. Its blocker exact: abort nullability non-total for intermediate observation-signed/attestation-unsigned because observation signing precedes attestation digest, while neither two-value abort branch validly represents abort inside that interval.

## 2. Mechanical Cartesian re-execution

I independently reconstructed the product:

```text
{OU,OS} x {AP,AD,AS} x {AA,A0,A1,A2}
```

and parsed the literal matrix at final design lines 523–560. Mechanical result:

```text
matrix_rows 24
expected 24
unique axis keys 24
missing []
extra []
ref_derivation_mismatches []
valid rows L01,L02,L06,L07,L08,L16,L17,L24
incomplete rows L04,L05
invalid rows L03,L09,L10,L11,L12,L13,L14,L15,L18,L19,L20,L21,L22,L23
invalid count 14
```

Ref derivation is internally consistent for all 24 literal rows:

```text
O1 IFF OS
S1 IFF AS
AB1 IFF AB != AA
```

This is a genuine positive. The r18 intermediate representational hole is now syntactically covered:

- `L16`: `OS/AP/A1`, observation ref non-null, detached attestation signature null, digest field null.
- `L17`: `OS/AD/A1`, observation ref non-null, detached attestation signature null, digest field non-null byte-equal.

The matrix also correctly recognizes that `OU+AD` is not impossible: an attestation digest can be formed while an enrolled witness has no observation-entry projection because the enrolled witness remains enumerated in `attestationWitnessRefs[]`.

Those positives do not close the blocker because branch construction is not the same as machine-decidable branch evaluation.

## 3. Blocker R19-01 — lifecycle evaluation points are not machine-decidable/provable

### 3.1 Exact defect

Design line 531 states:

```text
Untuk aborted evidence, axis O/AT dievaluasi exact pada abortTimestampUtc;
untuk AA, axis dievaluasi pada terminal evidence cutoff.
```

Neither evaluation point is machine-decidable from the artifact closure as specified.

For aborted evidence, the validator ultimately sees a final/post-hoc evidence closure. Presence of an artifact in that closure does not prove it existed before `abortTimestampUtc`; absence from that closure does not prove it did not exist before `abortTimestampUtc`. The design even allows the terminal producer-attestation artifact to be assembled after abort/cutoff. Therefore final artifact presence is not a time-indexed witness of the state at abort time.

The only fields that purportedly encode the ordering are inside the abort record itself:

- `signingStateAtAbort` at design lines 439–442;
- `attestationCanonicalDigestOrNull` at design lines 448–449.

Both are signer-declared content. Binding them into `abortSignature` through `WS04-WITNESS-ABORT-SIGN-V1` proves only that the witness signed those assertions; it does not independently prove that the assertions were true at the asserted time. A field cannot bootstrap its own ordering proof. Closure line 728 consequently overclaims when it says pre-digest abort is “dibuktikan” by `attestationCanonicalDigestOrNull=null`.

Scope precision: if the lane intentionally treats signer assertions as axioms, row selection can be made deterministic as a *closure-consistency* function. But that is weaker than the text's claimed exact evaluation at `abortTimestampUtc` and weaker than a construction-order proof. The defect is the unspecified gap between those two semantics; the docs must either consume independent ordering evidence or explicitly downgrade the matrix semantics.

### 3.2 Boundary attack exact

Consider one witness, one scope, and these three real event orders:

```text
Case X: observation-sign < abort < attestation-digest
Case Y: observation-sign < attestation-digest < abort < detached-attestation-sign
Case Z: observation-sign < attestation-digest < detached-attestation-sign < abort
```

Intended rows are respectively `L16`, `L17`, `L24`.

From final artifacts plus recompute digests, the validator cannot derive those orderings:

- `attestationCanonicalDigest` has no machine trusted creation timestamp.
- detached attestation signature input is exactly raw 32 bytes of `attestationCanonicalDigest` per design line 154 and domain matrix line 195; it contains no timestamp or sequence operand.
- signature value representation at design line 155 contains only `algorithmRef`, `signatureBytesHex`, and `trustRootRef`; it has no trusted signing-time field.
- abort fields are self-labelled by the same witness whose abort classification is being validated.

A witness/producer coalition can therefore choose the same final artifact set and attach different abort self-labels. Conversely, a witness can sign after abort; final artifact presence cannot establish whether the signature predated abort. The matrix's rows are enumerable, but the correct row is not machine-decidable as a historical lifecycle fact.

### 3.3 Internal contradiction: detached signature has no `signedTimestamp` payload

Line 573 states that an embedded observation signature or detached attestation signature “dengan payload `signedTimestamp`” after `abortTimestampUtc` is invalid.

For a detached attestation signature there is no such payload. The design itself specifies:

- unified framed 12-field payload with `signedTimestamp` is for production evidence and witness observation evidence;
- detached witness attestation signing is the raw32 digest input exception, not that framed tuple;
- signature object representation has no timestamp field.

Thus the post-abort invalidity rule for detached attestation signature is not executable as written. At best it is vacuous; at worst it falsely implies a timestamp operand that does not exist. This is exactly the boundary the r18 review required to be machine-exact.

The embedded observation side is also insufficient: the logical `signedTimestamp` slot maps to `observationTimestamp` for observation evidence, which is evidence content asserted by the witness. It is not an independent trusted signature-creation timestamp. Digest chaining can prove that an observation digest included in an attestation preimage existed before that preimage was computed, but it cannot prove ordering for aborts before digest formation, nor ordering of a detached signature relative to abort.

### 3.4 Terminal evidence cutoff is not an exact machine object

For abort-absent rows, the matrix uses “terminal evidence cutoff”. That phrase occurs as a prose evaluation point, but the design does not define a machine schema/authority for determining when the cutoff is reached. Line 573 requires absence/timeout evidence that records zero signed observation evidence, zero detached attestation signature, and attestation-digest presence at `evidenceCutoffUtc`; however:

- no logical object type for that absence/timeout evidence is inventoried at lines 883–888;
- no exact fields, signer/authority, timeout source, digest domain, or scan-window completeness rule are specified;
- `evidenceCutoffUtc` itself has no authoritative derivation rule.

Consequences:

- `L01` versus evidence-incomplete absence is not decidable machine-exactly;
- `L01` versus `L02` depends on an unowned scan-time fact;
- `L04`/`L05` are labelled reachable nonterminal/incomplete terminal, but no exact predicate distinguishes “still in progress” from “terminal cutoff reached”.

Closure line 728 is partially honest that this is not a cryptographic completeness proof, but honesty about weakness does not supply the missing machine-decidable contract.

### 3.5 Construction-order proof assessment

The narrow acyclicity claim is sound: if a signed observation evidence digest is bound in an attestation preimage, recompute of that preimage proves the observation bytes/digest were inputs to digest formation; post-digest observation cannot retroactively become input to the same preimage. The clarification that occurrence/abort artifacts are post-hoc terminal evidence rather than preimage inputs is also directionally correct.

But this construction-order proof covers only positive inclusion in a digest preimage. It does not prove the negative or temporal facts required by the lifecycle matrix:

- no proof that digest did not exist at abort time when `attestationCanonicalDigestOrNull=null`;
- no proof that detached attestation signature did or did not exist before abort;
- no proof of ordering between abort and digest formation;
- no proof that the terminal evidence cutoff occurred.

Therefore rows labelled “temporal contradiction” (`L18`, `L22`, `L23`) and the valid/invalid boundary among `L16`/`L17`/`L24` do not yet have machine-exact construction-order proofs.

### 3.6 Required correction

One of the following must be done machine-exactly; prose is insufficient:

1. Add trusted ordering evidence for each lifecycle transition relevant to abort evaluation — observation signing, attestation digest formation, detached attestation signing, and abort signing — using an exact trusted timestamp/sequence authority or append-only ordering proof, and make matrix axes consume those machine operands; or
2. Honestly redefine the matrix as final-closure shape consistency rather than historical evaluation at `abortTimestampUtc`. In that option, remove claims of temporal proof, rename abort classes as signer-declared consistency classes, state exactly which post-abort signatures cannot be detected, and make every row decision a function only of final closure bytes plus explicit scan evidence; or
3. Forbid the intermediate/pre-digest abort region by an exact construction rule, if the protocol cannot evidence it, instead of claiming to represent it temporally.

Until one option is implemented in the docs with exact operands and validator rules, R18-01 remains open in modified form.

## 4. Blocker R19-02 — matrix exactly-one claim fails for evidence multiplicity

Design line 560 claims every valid or invalid evidence closure maps to exactly one matrix row and no closure can satisfy two rows. That claim is false under adversarial multiplicity cases the design itself anticipates as invalid machine input.

### 4.1 Duplicate signed observation evidence

Axis `O` is defined at line 525 as:

- `OU`: no syntactically/domain-valid signed observation evidence for the scope;
- `OS`: exactly one signed observation evidence exists for the scope.

Construct closure `M1`:

```text
E1 != E2
both are syntactically valid signed witness-observation-evidence objects
both bind the same (witnessIdentity,runId,outputArtifactId,window) scope
no abort record
no attestation digest
```

Under the literal axis definitions:

- not `OU`, because signed observation evidence exists;
- not `OS`, because there is not exactly one.

Thus `O` has no value, so the closure maps to no row. If “domain-valid” is intended to include closure-level uniqueness, the matrix does not say so or define evaluation order; moreover the signed objects still exist as evidence artifacts and must be classified/rejected machine-exactly. A separate uniqueness rejection could be a valid design, but then line 560's claim that invalid closures map to exactly one matrix row must be narrowed and the validator layering must be explicit.

### 4.2 Multiple conflicting abort records

The abort axis is not cardinality-normalized. Construct closure `M2`:

```text
B1 and B2 are distinct abort records for the same witness/scope
B1 has signingStateAtAbort = observation-signature-before-attestation-signature
B2 has signingStateAtAbort = observation-and-attestation-signature-before-abort
both are individually syntactically/domain-valid signed abort records
```

If axis values are existential, the closure is both `A1` and `A2`, so it can satisfy two rows. If axis values presuppose exactly one abort record, the closure has no axis value. Either way exactly-one fails. The separate rule “max one distinct abort” does not repair matrix totality unless the matrix explicitly defines whether multiplicity is rejected before matrix evaluation or represented as invalid axis values.

### 4.3 Required correction

Make multiplicity machine-exact in one of two ways:

1. Extend axes/cardinality values so zero/one/many and conflicting abort labels are representable, with all multiplicity-conflict rows invalid machine; or
2. Define an exact pre-matrix normalization/rejection layer for duplicate observation evidence and multiple abort records, state the validator ordering, and narrow line 560 so it claims exactly-one only for canonical normalized closures rather than every valid or invalid evidence closure.

Without this, the matrix is neither mutually exclusive nor collectively exhaustive for the adversarial evidence universe it claims to cover.

## 5. Regression re-execution results

I re-executed the regression positives mechanically from the final git blob rather than trusting lane prose. Reviewer did **not** run full `npm run verify`, per task constraint; lane's npm/test claims remain lane claims, not independent evidence adopted here.

| Regression item | Result |
|---|---|
| measured-value register | PASS — 47 metric rows expand to 61 atomic measurements across exactly 10 atomic units; no invalid atomic unit; every unit maps to the exact variant required by line 164 |
| compound units | PASS — 13 register rows use slash-separated measurement dimensions descriptively, but atomic artifact units remain inside the closed 10-unit enum |
| host grammar probes | PASS — 15/15 reviewer probes behaved per grammar: `Example.COM.` canonicalizes to `example.com`; valid lowercase machine UUID accepted; underscore, empty labels, double dots, edge hyphens, 64-byte label, non-ASCII, leading whitespace, uppercase machine scheme/hex rejected |
| domain matrix | PASS — 17 scope rows, 16 distinct domain literals, no duplicate scopes; detached witness input row explicitly raw32 inheriting `WS04-ATTESTATION-PREIMAGE-V1` |
| ledger digest construction | PASS — reviewer toy two-entry recompute produced entry digests `ac754f5b3a97d9e62f93d97136f6d15046e531c234a0fb48391fd91a3d06c212` and `9bd8595b7950aefd01d127203eca12af4d7073fe0c2b5dc0e0682a4bcca4e384`, entry-set digest `bc76f123ba74818ff74f4248f949662958f885f93823b1beb954de68484d3ed2`; self-digest exclusion invariant held and ordinal mutation changed digest |
| checkpoint derivation | PASS — reviewer toy chain recomputed content digest `6413d295c4fab257f187d7b27ab07df9ff433ac731d15dba83cedd8e5c82fd1e`, entry digests `791986243609efb1a708d24b2604495ff7f600a90de70eea6c8bfda82307ea69`, `105d65df2766135b4fde48365779f5dd55cd280e689e890229091cba78162d56`, `a39b51b98ce3532fa86855e6ee6e3ba96e72022f7e8e8dc1dadc154b6ab7519e`; genesis zero prev, chain links, equality operands, and mutation sensitivity held |
| cadence anti-backdating | PASS — claimed `10:00/10:02/10:04` versus actual issuance `10:04:50/10:04:51/10:04:52` gives 3/3 equality mismatches; substituting actual times gives 1-second gaps below minimum 2, so attack remains rejected |
| upstream journal honesty | PASS — exact normative state sequence present; `GATES_PASSED`/`INCOMPLETE` explicitly not journal states; adapter-local recovery strings not claimed upstream-normative |
| adapter recovery mapping | PASS — ordinary non-recovery `recoveryAction=null`, and `adopt-as-sealed`/`retry-rename-once`/`discard-republish`/`quarantine-required`/`journal-corrupt-stop`/`probe-final-required` language intact |
| canonical consolidation | PASS — no `proofSignature` occurrence; no Addendum heading; §2.2A remains single canonical authority and upstream suite informational only |
| attestationId hygiene | PASS — stale tuple `attestationId` explicitly removed; observation object schema does not contain `attestationId` |
| closure honesty | PASS — round-19 status remains `CORRECTION ATTEMPTED ... NOT_CONFIRMED`; WS-04 remains `NOT_DISPATCHABLE`; U1/U2, B8, R2-06 remain upstream constraints; no owner/production GO claim |
| file scope | PASS — exactly two lane docs files in reviewed range |
| whitespace/conflict check | PASS — `git diff --check` over range exits 0 |

The toy digests above are reviewer-constructed mechanical probes, not lane golden vectors. They demonstrate that the documented canonical constructions are implementable and sensitive to the correct operands; they do not prove an implementation exists.

## 6. Positives round-19 that must be preserved

1. Embedded `observationSignature` and detached attestation signature terminology are now distinguished exactly.
2. `witnessEntries[]` is partial-capable, with null detached signature ref for observation-signed/attestation-unsigned states.
3. The literal matrix contains 24 unique Cartesian rows and internally consistent ref derivations.
4. `L16`/`L17` are the right representational shape for the r18 intermediate state.
5. `OU+AD` is correctly treated as reachable rather than impossible.
6. The abort record digest/signature domains bind `signingStateAtAbort` and `attestationCanonicalDigestOrNull` into the signed tuple.
7. Terminology cleanup now says embedded observation signature or detached attestation signature rather than ambiguous “signature”.
8. Regression positives from rounds 16–18 are textually and mechanically intact as detailed in section 5.
9. Closure propagation is mostly honest: it labels the round correction attempted/not confirmed, retains upstream blockers, and does not claim owner approval or production readiness.

These positives are necessary but insufficient for READY-INTEGRATE.

## 7. AT-PIN / evidence-pin evaluation

The reviewed branch pin is exact at `fe0d0a86dc35756f7c2b328f28697035a577b610`; final tree and file blobs match the evidence reviewed. The evidence range is mechanically clean and scope-correct. Therefore the pin is usable as a review target.

AT-PIN is **not** integration-ready because blockers R19-01 and R19-02 are substantive contract defects. This review does not push, merge, open PR, integrate, alter owner gates, or make a production/dispatch decision.

## 8. Verification of this review lane

Performed by this independent lane:

- exact branch pin and commit/tree/blob extraction from git objects;
- exact file-scope check over the range;
- `git diff --check` over the range;
- independent Cartesian parse and ref-derivation sweep of all 24 matrix rows;
- adversarial boundary analysis for pre-digest, post-digest/pre-signature, and post-signature aborts;
- host grammar positive/negative probes;
- measured-value union expansion;
- domain matrix count and inheritance check;
- reviewer toy ledger digest recomputation;
- reviewer toy checkpoint chain recomputation;
- cadence batch-backdating attack predicate check;
- closure honesty and upstream-constraint textual sweep.

Not performed:

- no full `npm run verify` (explicitly constrained);
- no rehearsal execution;
- no production copy inspection;
- no implementation review;
- no machine validator implementation;
- no owner decision, merge, push, PR, or production GO.

## 9. Final blocker list

| Blocker | Severity | Exact required closure |
|---|---|---|
| R19-01 lifecycle evaluation points not machine-decidable/provable | **blocking** | provide trusted ordering evidence or redefine matrix as final-closure consistency and remove temporal proof claims; define terminal evidence cutoff/absence-timeout evidence exactly |
| R19-02 matrix exactly-one claim fails under multiplicity | **blocking** | represent multiplicity/conflicting abort labels as invalid machine states or define explicit pre-matrix rejection/evaluation ordering and narrow the total claim |

Verdict remains **NEEDS-CHANGES**.
