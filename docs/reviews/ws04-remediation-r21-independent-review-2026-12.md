# WS-04 remediation round-21 independent review — 2026-12

## 0. Verdict exact

**READY-INTEGRATE**

Round-21 menutup mechanical dua residual blocker R20 yang menjadi scope review ini. Saya tidak menemukan gap Cartesian, overlap row, ambiguity derivation, atau regression invariant pada final git objects yang direview. Verdict ini hanya menyatakan branch remediation docs round-21 layak masuk tahap integrasi docs; ia **bukan** production GO, bukan owner decision, bukan dispatch authorization, bukan machine-validator proof, bukan rehearsal pass, bukan XG-27 pass, dan tidak mengubah status WS-04 `NOT_DISPATCHABLE`.

## 1. Evidence base exact git-object

Review ini dilakukan read-only dari git objects, bukan dari laporan lane. File final diekstrak langsung dari commit pin dan diparse independently.

| Item | Exact value |
|---|---|
| reviewed branch | `x/plan-ws04-rehearsal-remediation-r2` |
| branch pin verified | `7f7d0bdacf85effdc390e2d5f1a7eea5ad595286` |
| final tree | `32c5391467e9441dda41b34239ace08aac491515` |
| evidence range | `739ba26c4a855a161c874bfdc4f7ad4230be09af..7f7d0bdacf85effdc390e2d5f1a7eea5ad595286` |
| base tree | `59d3d4ed8a9f9a0acd660c534ddbe7d9d95f25be` |
| final design blob | `1d3b0ab241cb50e3450264f4036c57cf2628f01b` |
| final closure/contract blob | `d5a629c0a0e9f075b43f403e59abb24a6333a5d0` |
| integrate/keeper tip used for this review branch | `56d4e210fc4da0166d61a94107698e8771346889` |

Commits in range:

| Commit | Tree | Subject |
|---|---|---|
| `7f7d0bdacf85effdc390e2d5f1a7eea5ad595286` | `32c5391467e9441dda41b34239ace08aac491515` | Attempt round-21 attestation operand corrections |

Exact file scope in range, verified by `git diff --name-status`:

1. `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` — 155 insertions, 67 deletions;
2. `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` — 43 insertions, 0 deletions.

No implementation file, manifest, lockfile, script, package file, lane prompt, or non-lane file appears in the range. `git diff --check` over the range exits `0`. Diff hunks are confined to canonical array ordering, closure-scan fields, witness matrix/terminal derivation, multiplicity pipeline/truth table rows, resolved-digest occurrence wording, inventory rows 17f/17g, and the appended contract section 7V.

Input blockers were re-read from `docs/reviews/ws04-remediation-r20-independent-review-2026-12.md` on `integrate/keeper`: R20-01 terminal authority timestamp derivation not machine-total/unambiguous, especially `L01`; R20-02 producer-attestation artifact multiplicity/cardinality not machine-exact.

## 2. Mechanical Cartesian re-execution round-21

I independently reconstructed and parsed the literal tables from final design blob `1d3b0ab241cb50e3450264f4036c57cf2628f01b`; this is not the lane's parse.

```text
multiplicity truth table rows parsed: 90 (M01–M90)
cardinality universe: {<=1,N} x {0,1,N} x {0,1,N} x {0,1/A0,1/A1,1/A2,N} = 2*3*3*5 = 90
cartesian missing: []
cartesian extra: []
duplicate keys: []
row-numbering errors: []
first-error precedence errors: [] (observation -> detached-signature -> abort -> producer-attestation exact in all rows)
pass-normalization rows: exactly 16 (= 1*2*2*4 on Pmult<=1)
producer-attestation first-error rows: exactly 16 (M46,M47,M48,M49,M51,M52,M53,M54,M61,M62,M63,M64,M66,M67,M68,M69)
rejection literal counts: observation=30, detached-signature=20, abort=8, producer-attestation=16
```

```text
lifecycle matrix rows parsed: 24 (L01–L24)
cartesian universe: {OU,OS} x {AP,AD,AS} x {AA,A0,A1,A2} = 24
missing/extra/duplicates: none
ref derivation mismatches: [] — O1 IFF OS, S1 IFF AS, AB1 IFF AB!=AA holds in all 24 rows
valid terminal rows: L01,L02,L06,L07,L08,L16,L17,L24
incomplete/nonterminal rows: L04,L05
invalid rows: 14
```

```text
terminal-authority derivation table rows parsed: 24/24 for L01–L24 in order
AT labels match lifecycle matrix: yes, zero mismatches
missing/extra/duplicate shape rows: none
AP rows: L01,L04,L07,L10,L13,L16,L19,L22 — all use run set R without a scope operand and null iff R empty
AD rows: L02,L05,L08,L11,L14,L17,L20,L23 — all use R including exactly-one scope attestation a
AS rows: L03,L06,L09,L12,L15,L18,L21,L24 — all use R including exactly-one scope attestation a
```

Routing consistency spot-verified exact after expansion: rows with no multiplicity on `Pmult<=1` remain the round-20 16 normalization rows; `Pmult=N` does not rescue a closure into matrix; where an earlier observation/signature/abort multiplicity exists, the earlier literal wins; only the 16 rows with `Pmult=N` and no earlier multiplicity produce `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`.

## 3. Assessment defect R20-01 — CLOSED mechanical at docs level

R20-01 is closed for the reviewed contract text. The final design now makes `terminalAuthorityTimestampUtcOrNull` a closed aggregate evaluator construction, not a free choice among contemporaneity proofs:

1. Scan object operands are explicit at design lines 463–477: `terminalAuthorityTimestampUtcOrNull`, `terminalAuthorityProofRefOrNull`, `terminalAuthoritySourceAttestationRefs[]`, `evidenceClosureArtifactRefs[]`, `producerAttestationCandidateRefs[]`, and `runTerminalAuthorityAttestationRefs[]` are all recorded in the validator-derived object, so derivation is recomputable rather than implicit.
2. Design line 577 defines the input set exactly: canonical N1 representatives of all individually-valid `ws04-producer-attestation.v1` objects in the explicit closure vector whose `runId` is byte-equal to the scan `runId`, sorted by canonical reference string. This is a total function of the explicit closure vector.
3. The same line defines the per-attestation scalar exactly for the closed `proofClass` enum: trusted-token uses `issuanceTimestampUtc`; monotonic-transcript uses final checkpoint `authorityIssuanceTimestampUtc` byte-equal `checkpointTimestampUtc`. Invalid/missing proof shapes remain individual/domain validity failures, not ambiguous matrix inputs.
4. Empty set, non-empty maximum, and tie cases are all covered: empty returns null/null/empty; non-empty uses maximum integer-second timestamp; proof tie-break is lexicographically smallest canonical proof ref UTF-8; source attestations are sorted refs to the deduplicated attestations referencing that selected proof. There is no validator discretion left.
5. The per-shape table at lines 581–606 is total for all 24 lifecycle shapes. In particular `L01` is no longer structurally vacuous or ambiguous: as an `AP` row it uses the run set `R` without pretending that a scope attestation exists; if `R` is empty the operand is null and closure-final stays false, otherwise the same maximum-rule applies. This is fail-closed and deterministic.
6. AD/AS rows are also total: normalized matrix admission implies exactly-one scope attestation `a`, `a` is part of `R`, and its validated proof makes the authority timestamp non-null before the cutoff comparison.
7. The design is honest about the semantic boundary: non-scope proofs supply validated authority-time bytes only, not production/witness/completeness evidence for the target scope; multiplicity rejection is not rescued by this derivation. This is sufficient for the R20 correction because the requested property was machine-decidable exactness of the evaluation operand, not a stronger real-world completeness proof.

No residual R20-01 blocker found.

## 4. Assessment defect R20-02 — CLOSED mechanical at docs level

R20-02 is also closed for the reviewed contract text:

1. Scope identity is exact at line 608: `(runId,outputArtifactSchemaId,outputArtifactId,outputArtifactDigestValue,observationWindowStartUtc,observationWindowEndUtc)`. Producer-attestation candidates are filtered byte-exactly against that scan key with no missing/no extra within the explicit closure vector.
2. Byte-identical copies are deduplicated in N1 by full canonical object bytes including envelope/signature fields; `attestationCanonicalDigest` equality is explicitly not sufficient for copy identity. Canonical representative selection among references to the same byte-identical group is lexicographically smallest canonical ref, which is deterministic copy dedup rather than evidence selection.
3. Distinct valid producer attestations for the same scope key are reject-all in N2 with exact literal `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no canonical selection/tiebreak among distinct attestations exists. Precedence is exact: observation → detached-signature → abort → producer-attestation.
4. The operand boundary is pinned at lines 562, 567, and 574–575: after N0–N3, `deduplicatedProducerAttestationRefOrNull` is the sole producer-attestation operand; `resolvedAttestationCanonicalDigest` means exactly that artifact's digest field; axis `AS`, positional signature filtering, abort digest nullability/byte-equality, occurrence validation, and cross-channel projection no longer read an ambiguous digest from multiple attestations.
5. `attestationDigestPresentBoolean` is now location-pinned at lines 481–486: true iff the deduplicated producer-attestation ref in the explicit closure vector is non-null and digest recompute passes. The round-20 ambiguity about where the digest is present is removed.
6. Multiplicity cardinality is explicit in literal rows M01–M90 at lines 617–708. The added `Pmult` gate is total over `{<=1,N}` while preserving the round-20 ordering of the first three error classes. Matrix admission remains only for `multiplicityRejectionErrorOrNull=null` (line 613), and the total/disjoint outcome universe is restated at line 737.
7. The lifecycle matrix does not need additional producer-multiplicity matrix rows because such closures are pre-matrix rejections with exactly-one literals; nevertheless the multiplicity truth table explicitly represents every producer multiplicity combination. Cartesian totality remains total after this addition, as independently re-executed in section 2.
8. Run-global uniqueness is additionally stated at line 567 and negative validator expectations at line 751: two distinct valid objects with the same output-artifact/window scope in resolved run inventory or resolved evidence closure are invalid. This is a validator contract, honestly not claimed as already-installed production enforcement.

No residual R20-02 blocker found.

## 5. Regression re-execution results

I re-executed or mechanically spot-verified the required regression invariants from the final git blobs. I did not trust lane claims.

| Regression item | Result |
|---|---|
| active `proofSignature` | PASS — zero occurrences in final design blob; contract occurrences are historical/negative maintenance statements (`dihapus`, `tetap absent`, `proofSignature=0`), not active schema usage |
| Addendum headings | PASS — zero markdown heading occurrences containing `Addendum` in design or contract blobs; remaining occurrences are historical prose or the pre-existing `ownerPacketAddendumRef` field |
| domain separator inventory | PASS — 17 matrix rows, 17 separator-literal occurrences, 16 distinct `WS04-` literals, plus exactly the inherited detached-witness row; inventory rows 17e/17f/17g present at final design lines 1064–1066 and no round-21 separator added |
| checkpoint digest/time-authority equalities | PASS — exact predicates remain: checkpoint timestamp byte-equal authority issuance timestamp, signed payload tuple includes both timestamps, `checkpointEntryDigest` recompute equality, genesis/sequence/cadence/final-window rules, and batch-backdated rejection example |
| measured_value closed tagged union | PASS — §2.2A rule 12 retains 4 closed variants; independent metric-register parse gives 47 register rows, 61 atomic measurement expansions, and exactly 10 atomic units (`bytes,rows,count,ops,duration_ms,ratio,bytes_per_sec,rows_per_sec,hex_sha256,boolean`) |
| DNS LDH + machine-UUID grammar | PASS — positive LDH regex `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$` and machine regex `^machine:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` remain byte-exact at design line 168 |
| honest correction status | PASS — round-21 contract section says `CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED`; it does not claim independent confirmation, implementation proof, golden vectors, owner approval, rehearsal execution, or production GO |
| U1/U2/B8/R2-06 upstream-blocked | PASS — round-21 contract lines 805 and 835 explicitly retain U1/U2 acceptance, B8 trust/time-authority infrastructure, and R2-06 as upstream constraints; historical BLOCKED-UPSTREAM rows are unchanged because the contract diff is append-only |
| WS-04 NOT_DISPATCHABLE | PASS — design line 28 and round-21 contract lines 797/835 retain `NOT_DISPATCHABLE`; no READY/GO/dispatch claim introduced |
| Lane 28 hard-blocked/non-authorized | PASS — target range touches no lane prompt or dispatch file, target tree contains no `lane-prompts/post-migration/28*` file, and `conveyor-status.md` continues to state lane 28 is not implementation authorization; round-21 does not lift that block |
| file scope | PASS — exactly the two lane docs files in range |
| whitespace/conflict markers | PASS — `git diff --check` exit 0 |
| stale wording | PASS — zero final-design hits for old terminal derivation phrase `diturunkan byte-exact dari validated contemporaneity proof producer-attestation`, `dievaluasi exact pada`, `evidenceCutoffUtc`, `temporal contradiction`, or unresolved `byte-equal attestationCanonicalDigest` wording |

## 6. Positives round-21 yang harus dipertahankan

1. Terminal authority derivation is now a closed aggregate over the deduplicated run-attestation set rather than an unspecified one-proof selection.
2. `L01` has an explicit total derivation row: run set input, no fake scope operand, null on empty set, deterministic maximum-rule otherwise.
3. Scan object records the exact terminal-authority proof/source refs, making the derivation auditable/recomputable.
4. Producer-attestation cardinality is represented explicitly in the 90-row truth table without disturbing the 24-row normalized lifecycle matrix.
5. N1 producer-attestation dedup correctly uses full canonical bytes and rejects digest-equality-only copy identity.
6. N2 producer-attestation rejection has an exact literal and deterministic fourth precedence position; simultaneous violations still have exactly-one first error.
7. `resolvedAttestationCanonicalDigest` removes ambiguous singular digest operands from axis evaluation and abort byte-equality rows.
8. `attestationDigestPresentBoolean` is pinned to the explicit closure-vector operand.
9. Contract propagation remains honest: `CORRECTION ATTEMPTED ... NOT_CONFIRMED`, upstream constraints retained, WS-04 remains `NOT_DISPATCHABLE`, no implementation/owner/production claim.
10. Prior positives round 16–20 are intact: final-closure semantics, signer-declared abort timestamp downgrade, positional detached-signature filtering, occurrence-validation digest enforcement, canonical dedup discipline, and closed measured-value/host/checkpoint grammars.

## 7. Non-blocking residuals explicitly outside verdict

These are real limitations but not blockers to integration of this docs remediation branch:

1. There is still no executable WS-04 schema implementation, machine validator, golden-vector corpus, or independent property-test suite.
2. The terminal-authority aggregate is an evaluator construction over explicit closure input; it does not prove real-world completeness of that input vector.
3. Run-global producer-attestation uniqueness is a validator contract requirement, not evidence that production enforcement already exists.
4. The lane's reported `npm run verify` output was not used as evidence for this verdict. Because the reviewed range is docs-only and the task is mechanical git-object verification, full repository verification was not necessary to decide the two contract blockers.
5. WS-04 remains blocked on upstream/owner/implementation dependencies exactly as the contract states.

## 8. AT-PIN / evidence-pin evaluation

Reviewed branch pin exact `7f7d0bdacf85effdc390e2d5f1a7eea5ad595286`; final tree and blob hashes match the evidence reviewed. Range mechanically clean and scope-correct. AT-PIN is integration-ready **only as a docs remediation branch** because both R20 residual blockers are closed mechanical at docs level and the enumerated regression invariants hold. This review does not merge the target branch, does not authorize implementation or rehearsal, does not alter owner gates, and does not make a production/dispatch decision.

## 9. Verification of this review lane

Performed by this independent lane:

- exact branch pin, commit/tree/blob extraction from git objects;
- exact file-scope check and `git diff --check` over range;
- diff-hunk scoping verification;
- independent Cartesian parse of 90-row multiplicity truth table: row count, missing/extra/duplicate keys, numbering, first-error precedence, pass-normalization count, producer-first-error count;
- independent Cartesian parse of 24-row lifecycle matrix: row count, missing/extra/duplicate keys, ref derivation, valid/incomplete/invalid classification;
- independent parse of 24-row terminal-authority derivation table: shape order, AT consistency with lifecycle matrix, AP/AD/AS operand/result shape;
- adversarial re-reading of the exact R20 blocker text and comparison against final scan/pipeline/matrix wording;
- stale wording sweep and regression spot re-verification from final blobs.

Not performed:

- no full `npm run verify` (not necessary for this docs-only mechanical review; lane npm claims remain lane claims);
- no rehearsal execution, production copy inspection, implementation review, machine validator implementation, or golden-vector execution;
- no owner decision, merge of target branch, PR creation, production GO, or dispatch authorization.

## 10. Final blocker list

| Blocker | Severity | Exact required closure |
|---|---|---|
| none in reviewed round-21 scope | — | — |

Verdict remains **READY-INTEGRATE**.
