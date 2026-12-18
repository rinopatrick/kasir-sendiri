# Signing/trust/custody crypto adversarial review r2 — 2026-12

Lane: `x/audit-trust-custody-crypto-r2`
Base dispatch/HEAD: `ff20b4f2e5fd006b4bbeca05a0d9dc4248f34cb4`
Mode: read-only adversarial contract audit; docs-only; no implementation; no owner-gate decision; no freeze opening.

## Verdict

**NEEDS-CHANGES.**

Lane 25/XG-25 is not READY as a byte-exact, machine-checkable signing/trust/custody contract. The design has strong foundations — per-family domain labels, SHA-256 SPKI fingerprints, root digest chaining, fail-closed severity aggregation, and explicit private/public key separation — but ten blockers remain at exactly the points an attacker or independent implementer can exploit: digest identity, canonical bytes, signature stripping/binding, owner-decision authority, rollback/currentness, key-copy state, secret-scan coverage, replication quorum, deterministic failure reporting, and executable hard-gating.

Documents cross-read: the Lane-25 runbook, R1 review, lane prompt, archive-cutoff boundary design, artifact CAS contract, WS-03 adversarial reconciliation, incident-signing runbook, owner packet R4, decision 0021, trust-anchor substitution review, and read-only comparison code in `src/lib/canonical-json.ts`, `src/backup/signing.ts`, `src/db/exact-money-trust-anchor.ts`, `src/db/exact-money-operator-entrypoint.ts`, `src/backup/key-management.ts`, `src/backup/production-key-custody.ts`, and `package.json`.

## Numbered blockers

### R2-B01 — Small-JSON evidence digest identity is ambiguous/circular — critical

Evidence: root `contentDigest` is over `unsignedObject` without the object's own digest and without `signature` (`docs/ops/signing-trust-custody-runbook-2026-12.md` lines 131-137); `stripForRootDigest` removes root `contentDigest` and root `signature` (lines 573-590). Yet the digest taxonomy says document/assertion/content/evidenceRef digests are SHA-256 over final immutable bytes, with small JSON using canonical object bytes (lines 867-877), while `evidenceRef.contentId` must equal the digest (lines 353-357, 453).

Attack/ambiguity: for signed catalog/transcript/report/event objects, an implementer can either reference the logical stripped root digest or hash the serialized signed file. Those are different values. The latter also makes `contentId` incomparable with the `canonicalPayloadHash` actually verified. Two conformant-looking implementations can therefore produce incompatible evidence references.

Required correction: define one identity rule. For every Lane-25 root object, `evidenceRef.digest/contentId` must be the root digest produced by `stripForRootDigest`, not the hash of the serialized container. For non-Lane-25 small JSON, state whether identity is the logical canonical-object digest or exact canonical file bytes. If a final-file hash is needed, add a separate non-identity `serializationDigest`. Add a golden vector showing unsigned bytes, root digest, signed serialized bytes, and authoritative `evidenceRef`.

### R2-B02 — Canonical JSON is not yet byte-exact — critical

Evidence: canonicalization specifies UTF-16 code-unit key ordering and “JSON string escaping exact” but no escape table/reference algorithm (`docs/ops/signing-trust-custody-runbook-2026-12.md` line 129). Input rules prohibit exponent notation, noncanonical decimal, duplicate keys and trailing newline (lines 145-148) without defining a duplicate-preserving lexical parser. Budgets use UTF-8 byte length (line 177), but unpaired surrogates/Unicode scalar validity are not specified. Archive design repeats the same under-specified wording (`docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` lines 69-80). The existing helper is explicitly not authority and rejects bigint (`src/lib/canonical-json.ts` lines 6-8, 92-98, 128-129; runbook line 129).

Attack/ambiguity: JSON permits multiple encodings of the same string (`A` versus `\u0041`, escaped slash, hex case). UTF-16 ordering is precise in principle but untested for astral/surrogate cases. Standard parsers erase duplicate-key evidence and number lexemes, so the stated input rejections are not implementable as written. File-on-disk canonicality is also undefined.

Required correction: publish a versioned byte-level canonicalization algorithm: exact escape table, raw UTF-8 versus escape policy, lowercase/uppercase hex, Unicode scalar validation, duplicate-detecting parser, number lexical grammar/serialization, accepted input encoding/BOM/whitespace, and whether evidence files must be canonical bytes. Add golden vectors for astral keys, surrogate rejection, control escapes, duplicate keys, exponent notation, bigint, `-0`, budget overflow, and trailing newline.

### R2-B03 — Signature can be stripped; signer metadata, signing time, and ceremony are outside the cryptographic binding — critical

Evidence: root digest strips the whole `signature` object (runbook lines 575-578). The closed signature object has only nine fields and no `signedAt`, `signingTranscriptRef`, or protected-metadata digest (lines 393-403, 970-981). Signature remains optional on all four root objects (lines 487, 515, 541, 565); absence means unsigned, and production treatment is policy-dependent (lines 1054, 1162). Verifiers are nevertheless expected to validate epoch validity “at signing event” (line 1312).

Attack: removing a signature does not change the root digest or references to the artifact. If policy/not-applicable logic accepts unsigned evidence, strip attacks are invisible. `signerLabel` and `identityAssertionDigest` can be mutated without invalidating either digest or signature. No signature is bound to the `sign-artifact` transcript or to a protected signing time, so backdated signing and claimed ceremony participation cannot be disproved.

Required correction: make signatures mandatory for production/rehearsal trust-critical evidence; absent signature must be critical `XG25_SIGNATURE_INVALID`. Cryptographically bind protected signature metadata, for example by adding `raw32(sha256(canonicalObjectBytes(signatureWithoutSignatureBase64)))` to the domain-separated preimage. Add protected `signedAtUtcMicros` and a digest-bound signing transcript reference. Because this changes the preimage, use a versioned amendment/schema-domain bump rather than silently redefining `/v1`. Add drills for stripped signatures, mutated signer metadata, missing signing transcript, and backdated signatures.

### R2-B04 — `ownerDecisionRef` is forgeable/replayable and does not match R4 closure semantics — critical

Evidence: the object contains decision id/ref, document digest, duplicate decisionDigest, chosen option hash, artifact refs, nullable witnessTranscriptRef, and scope (runbook lines 238-252, 722-734). The witness ref may be null when the decision artifact itself is “evidence authority” (line 903), but no authority criteria exist. Owner-packet rules require dated digest evidence, owner signoff, and witness where applicable (`docs/runbooks/owner-approval-r4-evidence-packet-2026-12.md` lines 40-42). R4 has `decisionStatus`, closure schema/version, scope, expiry, environment, closure completeness, artifact refs, witness transcript, ratifier, and ratification checkbox (lines 1195-1214); Lane-25 has no status/expiry/closure-state equivalent.

Attack: content addressing does not create authority. An artifact-write attacker can mint a fake owner-decision document, hash it, and reference it consistently. Without owner-signature/witness anchoring and expiry/scope/status validation, the verifier validates a self-consistent forgery. Old decisions can be replayed across time, incidents, environments, and gates.

Required correction: define a versioned owner-decision artifact schema with gate id, decisionStatus, closure version, ratifier identity/time, chosen-option digest, exact applicability scope, environment/installation/incarnation, notBefore/notAfter or expiry, evidence refs, witness refs, and closure completeness. Require cryptographic owner approval or externally anchored physical/genesis witness; null witness must not suffice for custody-critical production decisions. Add invalid/replayed/expired/wrong-scope/self-approved decision drills.

### R2-B05 — Hash chains do not prevent rollback/truncation; incarnation/branch and chain heads are missing — critical

Evidence: catalog and transcript roots lack `incarnationId`, `branchSequence`, and externally anchored chain-head fields (runbook lines 472-516). Transcript chain scope is only installation/environment (line 1092). Yet fork authority is supposed to be per `(installationId,environment,incarnationId,branchSequence)` (line 1235). Verification reports include only `custodyCatalogRef` and no custody/transcript ledger id, through-sequence, or chain-head digest (lines 548-566). `trustedFingerprintSource` has a catalog digest but no sequence/currentness/freshness rule (lines 378-383).

Attack: a hash chain validates only the prefix presented. An attacker can hide later rotation, compromise, destruction, or movement events and present an older internally valid chain. Since newest timestamps are explicitly not a fork-resolution mechanism and timestamps are only observation times (lines 144, 1235), the verifier has no currentness root.

Required correction: add exact incarnation/branch identity to catalog/transcript/event roots or an immutable inheritance rule. Verification reports must commit to catalog, custody-ledger, and transcript-ledger `(id/scope, throughSequence, chainHeadDigest)`. Define independent read of externally controlled/write-protected heads, freshness/currentness rules, behavior when heads are unavailable, and fork handling without timestamps. Add rollback and truncation drills before rotation/compromise/destruction.

### R2-B06 — Key-copy lifecycle is internally inconsistent and not machine-checkable — major-blocking

Evidence: `keyCopyState` lacks `backup-copied` (runbook lines 209-210), while prose uses `sealed-offline/in-use-window -> backup-copied -> separated-copy` (lines 1207-1214). `custodyCopy` has no fields/digests for window open/close, post-move verification, copy creation method, destruction method, residual scan, transport-medium destruction, or deadline (lines 405-414), although prose requires those facts (lines 1241-1244). The valid ceremony kind for initial `lastCustodyTranscriptDigest` is undefined.

Attack/ambiguity: implementers cannot represent the state machine without choosing a private interpretation. Verifiers cannot deterministically detect an unclosed in-use window, missing post-move check, incomplete destruction, or invalid initial registration.

Required correction: reconcile enum/prose, then publish a state-transition matrix `(fromState, ceremonyKind/action, required steps/evidence digests, toState)`. Define exact transcript step kinds or new fields for every required fact, the valid initial transcript digest, and valid/invalid vectors for unclosed windows, missing post-move checks, destruction evidence, duplicate labels/fingerprints, and same-custodian copies.

### R2-B07 — Secret scan can pass vacuously; false-negative/false-positive boundary is undefined — critical

Evidence: `secretScan` is only scanner string, version string, scannedRefs, result, and canary ref string (runbook lines 345-351). For `pass`, only scanner and version must be non-null (line 459); scannedRefs may be empty. The only named drill is an armor canary (line 1430). Prohibitions include plaintext, seed/pass, hashes, encrypted blobs, transcripts, artifacts, logs, and evidence (lines 1467-1474), but detection semantics are not defined.

Attack: `pass` with `scannedRefs:[]` is conformant. Scanner identity/version is not content-bound. Encrypted or raw high-entropy key material is fundamentally indistinguishable from random data, so the prohibition cannot be proven by scanning. Naive scanning can also false-positive on public keys, signatures, hashes, compressed data, or ordinary base64.

Required correction: define exact coverage closure over every content-bearing artifact/evidence file, canonical JSON bytes, generated logs/transcripts, and captured output; missing coverage is incomplete/fail-closed. Bind scanner implementation and rule-set by digest. Make canary evidenceRef digest-bound. Define recursive decoding/archive/compression rules, binary/unknown-media handling, redaction, size limits, positive and negative control matrices. Explicitly state encrypted/random blobs cannot be proven non-key and must be prohibited/quarantined as artifact classes rather than claimed clean.

### R2-B08 — XG-23 replication quorum/degraded floor is absent from Lane-25 verification — critical

Evidence: CAS requires two independent verified copies for availability, write quorum two, zero copies fail closed, one copy `DEGRADED`, and degraded is not a valid production steady state (`docs/ops/artifact-cas-retention-contract-2026-12.md` lines 124-129, 211-214, 253). It deliberately separates content seal from quorum state (lines 227-241). Lane-25 artifact custody events have one endpoint and one verification object without replica domain/copy/independence fields (`docs/ops/signing-trust-custody-runbook-2026-12.md` lines 361-376). Backup copy count is owner-policy dependent (lines 1374-1379), and the check registry has no replication/quorum check (lines 911-928).

Attack: an artifact/catalog can be content-valid but present in only one copy or degraded according to CAS while Lane-25 reports pass. This silently weakens a cross-contract floor into optional policy.

Required correction: add digest-bound replica/quorum evidence: replica domain, copy id, independence class, per-copy verification, quorum result, degraded/repair state, and availability boundary. Add a critical `replication-quorum` check and versioned failure code. Verification reports must distinguish content-valid-but-degraded from availability-valid and block availability-dependent production use until repair/attestation. Add zero-copy, one-copy, same-domain-copy, corrupt-replica, and premature-repair drills.

### R2-B09 — Failure-code precedence and `not-applicable` semantics are nondeterministic — major-blocking

Evidence: each check has one nullable `failureCode` (runbook lines 385-391). Codes may arise from multiple checks and each check has multiple failure modes (lines 938-964), but aggregation defines only cross-check severity/order (lines 929-934). `not-applicable` requires proof (line 907) without an applicability matrix. Negative drills expect exact primary codes even for multi-defect inputs (`lane-prompts/post-migration/25-signing-trust-custody.md` lines 86-101; runbook lines 1397-1434).

Attack/ambiguity: two verifiers can report different exact failureReasons for the same input, and schema-invalid input has undefined downstream behavior. `not-applicable` can downgrade critical checks if self-generated proof is accepted.

Required correction: define short-circuit/continuation semantics, validity preconditions per check, per-check and cross-check precedence, and either ordered multiple failure codes or a deterministic primary/secondary rule. Publish an applicability matrix, including that missing signature on trust-critical production evidence is fail, never not-applicable. Add golden multi-defect failure vectors.

### R2-B10 — XG-25 is not machine-hard-gated on the executable release surface — critical operational gate gap

Evidence: `package.json` verification is only typecheck, exact-money static guard, and tests (`package.json` lines 7-21). Read-only search found no reference to `archive-cutoff-trust-bundle`, `signing-key-custody-catalog`, `artifact-custody-event`, `verification-report`, or `XG25` in `src`, `scripts`, `tests`, or `package.json`. R1 already records that implementation/verifier/harness is absent (`docs/reviews/signing-trust-custody-r1-2026-12.md` lines 392-395). Owner packet calls XG-25 a hard gate (owner packet lines 1186-1192), but that is paper governance without an executable refusal path. Existing exact-money trust-anchor gating (`src/db/exact-money-trust-anchor.ts` lines 89-106) is legacy evidence gating, not Lane-25 catalog/transcript/custody/quorum/report verification.

Attack/operational consequence: documents can say STOP/fail-closed, yet cutover can still proceed through omission or manual misreading because no production command consumes and enforces the Lane-25 verification report/trust bundle.

Required correction: after owner freeze preconditions are properly opened, implement explicit adapters/verifier and make boundary/cutover CLI refuse sealing when the Lane-25 report is absent/not pass, chain heads stale, hard checks missing/not-applicable, quorum degraded, or owner decision invalid. Wire golden vectors and ND-01..ND-30 into automated verification. Until then label XG-25 “not machine-hard-gated”.

## Cross-checks that did not become blockers

1. The previous-epoch golden vector was independently recomputed. Canonical object bytes: 582; label bytes: 53; preimage bytes: 636; digest `bf780e764fb2da3105f83368dcf755db63d21e069b620e1ddcfde2b4aaeda23a`, matching the runbook. Formula arithmetic is consistent; rollback/currentness is the remaining issue.
2. Base64 validation is substantially sound because the exact 88-character regex plus canonical round-trip requirement rejects whitespace, base64url, missing padding, wrong length, and non-canonical low bits. The round-trip requirement should be repeated in the type notation, but §5.2B is normative.
3. Fingerprint construction — SHA-256 over Ed25519 SPKI DER, lowercase hex, exact 113-byte PEM — is internally consistent and matches existing backup signing practice.
4. Lane-25 domain-separated preimage is conceptually separate from legacy exact-money canonical-payload signatures; no direct cross-family preimage collision was identified. The critical signature issue is unprotected metadata/ceremony/time, not Ed25519 domain separation itself.
5. The CAS document correctly separates content validity from quorum/availability and rejects degraded steady state. The defect is Lane-25's failure to import that floor.
6. Private-key exclusion is normatively prohibited; the blocker is enforceability/coverage, not absence of the prohibition.

## Freeze and verification posture

Implementation freeze opened/changed by this lane: **zero**. No `src/`, `scripts/`, `package.json`, lockfile, implementation, owner decision, or freeze file was modified. Full `npm run verify` was intentionally not run per dispatch. Final lane verification is limited to diff whitespace validation and exact commit/file reporting.

## Bottom line

R1 improved structural exactness, but adversarial r2 shows the contract is still not implementable independently without private interpretation and does not yet resist the evidence-writing attacker it explicitly models. The required path is a versioned contract amendment closing R2-B01..R2-B10, golden vectors for byte-level behavior and failure precedence, and only then freeze-gated implementation. Verdict remains **NEEDS-CHANGES**.
