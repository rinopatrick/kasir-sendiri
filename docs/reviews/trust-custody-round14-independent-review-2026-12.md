# Trust custody remediation round-14 independent review

Verdict: **NEEDS-CHANGES**

Round 14 closes the round-13 signature-ceremony defect, the verification-report checkId registry defect, the verification-report scan-coverage omissions, the final-report scan-boundary defect, the malformed scan mutation JSON, and the key-copy creation-method contradiction. Independent end-to-end recomputation also confirms the 29-object §5.2D.18 baseline bundle is canonical-byte exact, terminal-digest exact, cross-reference resolvable, placeholder-free inside §5.2D.18, protected-metadata exact, and Ed25519-valid for all five signed objects.

The bundle still cannot integrate because scan-pass validity is not exact for every scan-bearing object. `XG25-BASELINE-SCAN-ATTESTATION` claims `result:"pass"`, but its published 12-ref coverage set is not the exact schema-aware projection required by §5.2D.5/§5.2D.10: under the direct object projection it contains six extra refs; under a transitive artifact-payload interpretation it is still inconsistent because it includes catalog inputs while omitting the referenced generation transcript itself. In addition, the authoritative §5.2D scan-topology vector still contains stale prose saying the coverage digest is the hash of a canonical array, contradicting the authoritative versioned object wrapper used by the bytes.

This review is read-only, docs-only, not implementation authorization, not an owner decision, not a production decision, and not production GO. R2-B10 remains open: there is still no executable XG-25 machine hard gate.

## Evidence basis

No semantic evidence was taken from the mutable worktree. Evidence was read from git objects in the exact requested range and extracted to temporary files only for parsing/recomputation.

| item | object/id |
|---|---|
| range base / merge-base | `fd2d7baef7f9d6d6bfd4e5909656e1d253070e87` |
| reviewed head commit | `42b0a1945916f350deb9a40d8ca5e5a4f879bdab` |
| reviewed head tree | `d1697a8c4083d063a912557fe8ee9305d4a45aa4` |
| reviewed branch | `x/plan-trust-custody-remediation-r3` |
| runbook base blob | `71969d65f04718a28b31798aea0b201096bac483` |
| runbook head blob | `5bd61dc5daa919880038f58369beccd772330e75` |
| r1 review base blob | `5b01c534a9d1d50e264a275f2690fc75f4ae9a8b` |
| r1 review head blob | `957159e1c12d18a6ad20cb00bd95f86c0b1454e0` |
| round-13 review head blob | `c9076971e28f84cc0caf5114cabd36a550425045` |
| canonical keeper round-13 blob | `c9076971e28f84cc0caf5114cabd36a550425045` |

The round-13 review blob added in the reviewed range is byte-identical to the canonical `integrate/keeper` review blob.

Relevant exact head-blob locations:

- creation-method binding: runbook line 1682;
- scan projection registry: line 1698;
- 31-code failure union and 18-check canonical order: line 1754;
- scan closure constructibility and extra-ref failure rule: line 1762;
- round-14 signing/scan topology statement: line 2312;
- artifact scan attestation: line 2485 ff.;
- final-report scan attestation: line 2640 ff.;
- scan mutation vector: line 2291 ff.

## Independent recomputation summary

| check | independent result |
|---|---|
| §5.2D.18 object count | 29/29 JSON objects parsed without error |
| canonical metadata | 29/29 `canonicalBytesLength` and `canonicalBytesSha256` exact |
| canonical round-trip | 29/29 parse→canonical serialize byte-exact |
| terminal digest recomputation | 10/10 digest-bearing objects exact after removing only the prescribed terminal digest/signature material |
| digest/evidence/artifact references | 165 reference projections checked; 0 unresolved, 0 contentId mismatches, 0 byteSize mismatches |
| repeated-single-character hex placeholders inside §5.2D.18 | 0 |
| protected metadata | exact 10 fields on all 5 signed objects |
| public key fingerprint | SHA-256(SPKI DER) = `a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5` |
| Ed25519 verification | 5/5 pass independently against exact domain-separated preimage |
| report checks | exactly 18 canonical checkIds, exact registry order, 0 unknown, 0 missing |
| report outcome | internally consistent pass; `failureReasons` empty |
| scan object nullability | all six pass-claiming scans have non-null scanner/version/implementation/ruleset/coverage/positive/negative/canary fields |
| scan array ordering | all six `scannedRefs` arrays exactly sorted by `(contentId,digest,byteSize)`; no duplicates |
| scan closure digest form | all six closure digests recompute exactly as SHA-256 of versioned object wrapper |

The scan closure-digest row means only that the digest matches the published refs. It does not prove the refs are the required exact set; one scan fails that separate semantic test below.

## Canonical object evidence table

All byte lengths and SHA-256 values below were independently recomputed from the exact canonical literals in head blob `5bd61dc5daa919880038f58369beccd772330e75`.

| object | bytes | canonical SHA-256 | terminal field/value |
|---|---:|---|---|
| `XG25-BASELINE-UPSTREAM-SNAPSHOT` | 138 | `db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679` | — |
| `XG25-BASELINE-LINEAGE-PROOF` | 186 | `41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c` | — |
| `XG25-BASELINE-PROCEDURE-DOCUMENT` | 148 | `7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27` | — |
| `XG25-BASELINE-SIGNING-PROCEDURE-DOCUMENT` | 166 | `5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8` | — |
| `XG25-BASELINE-KEY-GENERATION-OBSERVATION` | 161 | `59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9` | — |
| `XG25-BASELINE-KEY-INVENTORY-RECORD` | 267 | `1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4` | — |
| `XG25-BASELINE-TRANSCRIPT` | 7202 | `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` | `transcriptDigest`/`0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |
| `XG25-BASELINE-CATALOG` | 3361 | `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` | `catalogDigest`/`32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| `XG25-BASELINE-CATALOG-SIGNING-TRANSCRIPT` | 7178 | `a80d66c5402879005fd41610ad7eeac9785dd2fa73e68443c911784143a0ca89` | `transcriptDigest`/`8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031` |
| `XG25-BASELINE-BASELINE-ARTIFACT-PAYLOAD` | 239 | `195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185` | — |
| `XG25-BASELINE-SCAN-NEGATIVE-DRILL` | 92 | `7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db` | — |
| `XG25-BASELINE-SCAN-POSITIVE-CONTROL` | 98 | `31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22` | — |
| `XG25-BASELINE-SCAN-NEGATIVE-CONTROL` | 98 | `e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624` | — |
| `XG25-BASELINE-SCANNER-RULESET` | 99 | `bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0` | — |
| `XG25-BASELINE-SCANNER-IMPLEMENTATION` | 103 | `7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714` | — |
| `XG25-BASELINE-SCAN-ATTESTATION` | 4076 | `af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55` | `attestationDigest`/`1c94277cbabb4c776667fae16a43848a21e59c6ff871435c3fd08c6973b72070` |
| `XG25-BASELINE-RESTORE-POLICY` | 85 | `d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72` | — |
| `XG25-BASELINE-WRITE-WITNESS` | 159 | `acceeba68e91bb84d92426683bdebac89dbff626bb834ab7f20c117aa1f4eb93` | — |
| `XG25-BASELINE-WRITE-OUTCOME` | 359 | `b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a` | `outcomeDigest`/`f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9` |
| `XG25-BASELINE-INDEPENDENCE-EVIDENCE-A` | 201 | `671f4f7d7c3fbe499d96230db2f52ea7ae0b7e22b7e22d0bd0cc21aee13e6804` | — |
| `XG25-BASELINE-INDEPENDENCE-EVIDENCE-B` | 201 | `b4e8a01cb5ca94c8755eb637d0b1500421ff622889a6ee8716ec95b724eebdca` | — |
| `XG25-BASELINE-INDEPENDENCE-PROOF-A` | 293 | `50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998` | `assertionDigest`/`ae63bf2647174d1742b4f7f1c9434d1cc170c842ddefbbb2bf675e34e94515b0` |
| `XG25-BASELINE-INDEPENDENCE-PROOF-B` | 293 | `886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c` | `assertionDigest`/`13732f39858fd31bcdcd0316a06b65775490749f4692a9e406690f5dce5016a0` |
| `XG25-BASELINE-REPLICATION-QUORUM` | 2962 | `471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de` | — |
| `XG25-BASELINE-CHECKPOINT-CUSTODY-PROOF` | 143 | `fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad` | — |
| `XG25-BASELINE-CHAIN-HEAD-CHECKPOINT` | 1669 | `62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb` | — |
| `XG25-BASELINE-REPORT-SIGNING-TRANSCRIPT` | 7193 | `31c3386dd3403d3d73704214e32f0022521cbd35d9bc5cc1c0ec9e1856947152` | `transcriptDigest`/`4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf` |
| `XG25-BASELINE-VERIFICATION-REPORT` | 20193 | `fa4be75394ab86c92a9a327017c4a77ed1b0fb052b1ae7cdd149f3ae0016eef6` | `reportDigest`/`3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8` |
| `XG25-BASELINE-FINAL-REPORT-SCAN-ATTESTATION` | 5875 | `c3e04f1b53a5189ec3c32d6a6d15f0285236ba8927de60092ba08c228d32e98e` | `attestationDigest`/`6f127909db09c4261297329f2f6847b4bea441320df20aa593bd47833525819c` |

## Signature and ceremony verification

| signed object | protected metadata digest | payload binding | Ed25519 |
|---|---|---|---|
| `XG25-BASELINE-TRANSCRIPT` | `5bf476e8b2def25cb7c44f1141e36738cf2fb2469bb4aeb32b3437f79b3e945d` | exact | pass |
| `XG25-BASELINE-CATALOG` | `fe4780c8e047934a51fc12084cdc4932ed58f7b7d2e5629a6e009d79d1d6c21f` | exact | pass |
| `XG25-BASELINE-CATALOG-SIGNING-TRANSCRIPT` | `57fe6cdb6c083acc716c8aca602efd1e42ed21c868f052678a4eb0fff3f5a81b` | exact | pass |
| `XG25-BASELINE-REPORT-SIGNING-TRANSCRIPT` | `3a1d208f7e0e7712b9a05c7e7bde6aa6d170023e223372b3999b6ca198e43a8f` | exact | pass |
| `XG25-BASELINE-VERIFICATION-REPORT` | `6039f0a2e82549f348922fbbfcaca6217917e267cf572706e23a27545aebddb7` | exact | pass |

For each signed object the exact preimage was reconstructed as `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash) || raw32(protectedMetadataDigest)`. Preimage lengths were 127 bytes for transcripts and 123 bytes for catalog/report. The signatures verify against the catalog epoch key whose SPKI fingerprint independently recomputes to `a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5`.

Ceremony topology now passes the round-13 attack:

- both transcript roots use `signingTranscriptRef:null`;
- catalog references `transcript-sign-catalog-001` by exact transcript id/digest and exact unsigned transcript evidence tuple;
- report references `transcript-sign-report-001` by exact transcript id/digest and exact unsigned transcript evidence tuple;
- each referenced ceremony is `sign-artifact` with steps `sign-artifact-operation`, then `xg25-signature-binding`;
- binding result is `pass` and `expectedDigest == observedDigest == canonicalPayloadHash`;
- participant label `owner` exactly equals `signerLabel`;
- catalog `signedAtUtcMicros` 1767225603150000 lies inside 1767225603100000..1767225603200000;
- report `signedAtUtcMicros` 1767225607150000 lies inside 1767225607100000..1767225607200000;
- report signing transcript sequence 3 is not circularly embedded in the report; the report chain-head snapshot intentionally stops at sequence 2.

No signature-ceremony circularity was found. Witness mode remains `not-required-fixture`; this is contract-topology closure, not operational witness truth.

## Round-13 blocker closure matrix

| round-13 finding | round-14 independent disposition |
|---|---|
| R13-B01 signature-ceremony binding invalid | **closed for fixture contract**. Topology, participant, digest, timing, and non-circularity checks pass. |
| R13-B02 transcript scan pass invalid because scanner/ruleset/coverage/controls null | **closed for the three transcript scans**, but broader scan-pass validity still fails for the artifact scan attestation; see R14-B01. |
| R13-B03 12 checkIds outside canonical registry | **closed**. Exactly 18 canonical checkIds in exact order; no unknown or missing ids. |
| R13-B04 report scan closure missing seven nested verification-input refs | **closed**. The report 20-ref set exactly matches recursive syntactic projection and includes all seven previously missing evidence refs with corrected round-14 digests. |
| R13-B05 final-report scan boundary not closed | **closed**. Subject is report root digest `3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8`; scanned refs include unsigned report identity bytes (`19049`) and exact signed report bytes (`20193`, SHA-256 `fa4be75394ab86c92a9a327017c4a77ed1b0fb052b1ae7cdd149f3ae0016eef6`). Null `consumerIntakeRef` is acceptable because scan-before-publication attestation exists. |
| R13-B06 scan full-mutation vector malformed/stale | **mechanically closed**, but stale explanatory prose remains; see R14-B02. |
| R13-B07 key-copy creation-method contradiction | **closed**. Create/open/close use `generated-inline`; backup uses `duplicated-copy`; closed shapes and nullability exact. |
| R13-B08 shallow digest-linked fixture evidence | **still limited, honestly disclosed**. Not a regression and not production proof. |

## New round-14 blockers

### R14-B01 — Artifact scan attestation coverage is not the exact required scan set — critical

`XG25-BASELINE-SCAN-ATTESTATION` claims `scan.result:"pass"` and publishes 12 sorted refs. Its object-wrapper digest `ac61ebfcde1906fc7978b26a7692edcf722600837b2928116dde964c3570db07` correctly recomputes over those published refs. That only proves internal consistency. It does not prove coverage exactness.

Under the direct scan-bearing-object projection required by runbook line 1762, the scan attestation object contributes only:

1. `scanAttestation.subjectRef` — artifact payload `195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185`, 239 bytes;
2. scanner implementation `7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714`, 103 bytes;
3. scanner ruleset `bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0`, 99 bytes;
4. positive control `31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22`, 98 bytes;
5. negative control `e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624`, 98 bytes;
6. canary negative drill `7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db`, 92 bytes.

The published set additionally contains these six refs:

| extra ref | digest | bytes |
|---|---|---:|
| catalog unsigned identity | `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` | 2215 |
| key inventory record | `1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4` | 267 |
| lineage proof | `41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c` | 186 |
| key generation observation | `59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9` | 161 |
| generation procedure document | `7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27` | 148 |
| upstream snapshot | `db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679` | 138 |

Line 1762 is explicit: missing refs make scan incomplete and **extra refs are coverage mismatch**. No published exclusion rule id exists for these extras. No schema-aware projection registry exists for the fixture artifact payload that would turn its plain `catalogDigest`/`transcriptDigest` strings into typed evidence refs.

A transitive interpretation does not rescue the set. If the artifact payload's plain digest fields are treated as semantic links, then both catalog digest `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` and generation transcript digest `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` are equally direct links. The published scan set includes catalog but omits the generation transcript object itself. Conversely, it includes generation transcript inputs (procedure, lineage, upstream snapshot, inventory, observation). No deterministic §5.2D rule explains scanning a linked object's inputs while excluding the linked object itself, nor why catalog and transcript are treated differently.

Therefore neither direct projection nor transitive-artifact interpretation yields the published set exactly. The scan attestation's `pass` verdict is invalid as machine evidence. Because the verification report's `secret-scan` pass depends on this attestation as scan evidence, the baseline scan/verification chain remains blocked even though the report's own 20-ref projection is now exact.

Required correction: define exact scan-attestation coverage semantics schema-awarely and regenerate the attestation so `scannedRefs` is exactly that deterministic set, or narrow the scan scope and remove unjustified extras. Do not merely recompute the wrapper over the same ad hoc set.

### R14-B02 — Authoritative scan vector prose still contradicts object-wrapper coverage construction — major

`XG25-V-SCAN-TOPOLOGY-001` is now byte-consistent and uses the correct versioned object-wrapper closure:

```text
coverageClosureDigest = 90feb2e5095bb7a903e0820baeb05ee125a0a56a2bae0b83927745ca266bf3da
object-wrapper recompute = match
plain-array recompute = mismatch
```

However, explanatory text beside that authoritative §5.2D vector still says the closure digest is `SHA-256 canonical array scannedRefs`. That statement is false for the authoritative construction. Since §5.2D is the sole normative oracle, this is not harmless historical prose; it is an internal contradiction in the active oracle and can lead an implementer back to the superseded array-style construction rejected in round 13.

Required correction: change vector prose to name the exact versioned object wrapper (`scanCoverageVersion` plus `requiredRefs`) or explicitly mark the sentence superseded/non-normative. Then regenerate/re-pin affected explanatory metadata if canonical text bytes are treated as vector evidence.

## Regression verification for rounds 8-13

Passed independently:

- all 36 non-§5.2D.18 vector JSON literals parse; 0 parse errors;
- all published vector canonical byte lengths and hashes match exact literals;
- `XG25-V-FULLMUT-SCANATTESTATION-SCAN-RESULT` is valid JSON, canonical length 2885, canonical SHA-256 `06a7489d1fe9298d453cef9f30b2ca570618b17505494e38e0b4b4efb1fe504f`;
- mutated scan terminal attestation digest recomputes exactly to `b3e0b760f14fe7725136d72b1349cae58087c6fec4c3363c7184117d1162427b`;
- mutated scan closure uses object wrapper, not superseded array hash;
- root-family candidate vectors for catalog, transcript, artifact event, and verification report each have exact unsigned/signed hashes, terminal root digest, exact 10-field protected metadata, exact protected metadata digest, exact published preimage, and valid Ed25519 signature;
- key-copy vectors have exact closed 20-field `after` shapes; create/open/close use `generated-inline`, backup uses `duplicated-copy`; backup-copied required destruction/post-move/residual/transport fields remain null;
- key-copy transition tuples match the published lifecycle matrix for create/open/close/backup;
- verification-report check ids are exactly `canonical-schema` through `replication-quorum` in canonical order;
- replication quorum evidence resolves byte-exactly; two copies are independent offsite copies, both verify the same artifact payload, quorum state is internally consistent, and write outcome linkage uses terminal digest `f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9`;
- no repeating-single-character hex digest placeholders occur inside §5.2D.18. Repeating placeholders remain in older pre-D18 fixture vectors, but those are explicitly not integrated baseline evidence.

## Non-blocking limitations

1. Fixture evidence remains shallow. Scanner implementation, ruleset, controls, checkpoint custody, replication independence, and write witness objects are canonical real-byte fixture assertions. They test machine topology/oracle shape only. They do not prove real scanner behavior, real independent copies, real offsite read paths, or real ceremony witness presence.
2. Verification-report chain-head snapshot stopping at transcript sequence 2 is coherent only because line 2312 explicitly defines it as evaluation-time evidence and sequence 3 as post-evaluation signing evidence. Consumers must not reinterpret it as current head evidence after the report-signing transcript exists.
3. Deferred per-ND exact byte-package matrix, exhaustive negative mutation matrix, and full incident/destruction key-copy matrix remain deferred. They continue to block broader negative-oracle readiness, but they are not the cause of this round-14 verdict.

## Required round-15 scope

1. Correct R14-B01 by defining and generating exact scan-attestation coverage, with no ad hoc extras and no asymmetric transitive treatment.
2. Correct R14-B02 by removing stale array-closure prose from authoritative scan vector text.
3. Re-run end-to-end independent recomputation after regeneration; do not patch only the attestation digest or wrapper digest.
4. Preserve round-14 positive properties: 29-object canonical integrity, signature ceremony topology, five valid signatures, exact report check registry/order, exact report scan projection, final-report scan boundary, key-copy binding, and zero D18 placeholders.

Final verdict: **NEEDS-CHANGES**.
