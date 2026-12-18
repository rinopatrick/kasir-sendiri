# Lane 25 — Signing/trust custody evidence contract

Kamu lane implementasi `post-migration-25-signing-trust-custody` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **pre-migration trust/custody evidence infrastructure lane** untuk XG-25 dan boundary trust bundle. Tugasmu mengimplementasikan machine-checkable evidence contract yang dirancang di `docs/ops/signing-trust-custody-runbook-2026-12.md`: custody catalog, witness transcript, artifact custody ledger, verification report, domain-separated signing/verification, negative drills, dan integration adapters yang dibutuhkan boundary/copy-forward/EM6 evidence.

Lane prompt ini adalah dispatch instruction, bukan semantic authority kedua. Bila prompt ini bertentangan dengan `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` atau design authoritative lain, STOP dan minta amendment. Integrated adversarial audit WS-03 menunjukkan sequencing/artifact registry/XG closure **belum settled**; downstream boundary/copy integration tetap conditional pada pending R4 amendment/artifact-registry contract. Jangan membaca R3 seolah-olah closure sudah final.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk lane signing/trust custody evidence dan menyatakan sequencing terhadap WS-01, WS-02, WS-03b/c/d/e, WS-04, dan lane operasional custody nyata. Jika freeze masih aktif atau scope belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `pwd`, `git remote -v`, `git rev-parse HEAD`, dan pastikan berada di repo/worktree `kasir-sendiri` yang remote-nya `rinopatrick/kasir-sendiri`. Jika repo/path/anchor salah, STOP dan laporkan; jangan self-correct dengan clone/copy.
3. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — cross-design authority sementara, terutama artifact matrix, sequencing §5, XG-15..XG-28;
   - `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — adversarial audit terhadap R3: bukan amendment/authority baru, tetapi wajib sebagai dependency warning bahwa sequencing, artifact registry, dan XG closure belum settled sampai R4 amendment/artifact-registry contract owner-approved ada;
   - `docs/ops/signing-trust-custody-runbook-2026-12.md` — contract lane ini, dengan complete machine contract authoritative XG25-R4 §5.2D;
   - `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` — audit adversarial canonical yang harus ditutup oleh implementation, bukan dianggap ratification;
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` terutama section 9 — `archive-cutoff-trust-bundle.v1`, signature payload exact, pipeline verifier;
   - `docs/reviews/archive-boundary-amendments-r2-2026-12.md` ABR2-09;
   - `docs/decisions/0021-exact-money-evidence-signing-boundary.md`;
   - `docs/runbooks/backup-key-custody.md`;
   - `docs/reviews/key-custody-validation-2026-12.md` — executable CLI evidence dan documentation gaps;
   - `docs/reviews/trust-anchor-key-substitution-fix-2026-12.md`;
   - `docs/ops/production-copy-governance-2026-12.md`;
   - `docs/ops/em6-streaming-redesign-2026-12.md` R3-09 dan packaging sidecars;
   - `docs/ops/copy-forward-engine-design-2026-12.md` terutama owner decisions 2–4, artifact root, data protection, cleanup, retention/destruction;
   - `src/backup/signing.ts`, `src/backup/key-management.ts`, `src/backup/production-key-custody.ts`, `src/db/exact-money-trust-anchor.ts`, `src/db/exact-money-operator-entrypoint.ts`, dan tests terkait pada HEAD aktual.
5. Re-check HEAD, schema aktual, CLI aktual, dan line references. Jangan menyalin line reference lama tanpa verifikasi.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Jangan membocorkan private key material, secret, credential, raw production rows, attachment bytes, internal path operator-facing, atau sensitive custody location detail. Tests hanya memakai fixture ephemeral.
8. Jangan melonggarkan fail-closed, signing trust boundary, environment separation, approval semantics, artifact content binding, owner gates, atau negative tests demi green.
9. Commit incremental sesuai slice TDD. Jangan push kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.
10. Lane implementation ini tidak menjalankan production key ceremony dan tidak menyentuh production database/media. Production-shaped evidence hanya fixture/rehearsal tagged sesuai environment.

## Misi

Implementasikan evidence infrastructure yang membuat XG-25 machine-checkable:

- `kasir-sendiri.signing-key-custody-catalog.v2` canonical schema, builder/parser/validator, monotonic sequence, exactly-one-active, epoch ordinal/fingerprint recompute, rotation/compromise chain validation;
- `kasir-sendiri.signing-key-ceremony-transcript.v2` canonical schema, builder/parser/validator, chain/previous transcript validation, participant/step/artifact/deviation/witness/secret-scan structure;
- `kasir-sendiri.artifact-custody-event.v2` JSONL canonical event writer/reader/verifier, sequence/previous digest/chain head validation, artifact content binding, native evidence references;
- `kasir-sendiri.signing-trust-verification-report.v2` builder/parser/validator dengan outcome exact `pass`/`fail-closed`/`quarantined`;
- explicit domain-separated signing preimage/verifier untuk evidence family baru, plus compatibility adapter read-only untuk exact-money operator evidence domain existing;
- adapter contract dari custody catalog/transcripts/reports ke `archive-cutoff-trust-bundle.v1` tanpa mengubah semantic authority boundary;
- fixture negative drill harness untuk seluruh ND-01..ND-40 yang applicable pada implementation surface;
- operational secret scan dan redaction guards untuk evidence artifacts/transcripts/reports;
- documentation/tests yang truthful: implemented truth saja, bukan production readiness claim.

Lane ini bukan lane migration execution, bukan lane boundary/copy-forward/EM6 implementation, bukan owner ceremony production, dan bukan production GO.

## Dependency contract non-circular

| Concern | Lane 25 harus membuktikan sendiri | Input/decision wajib | Downstream hard gate di luar completion Lane 25 |
|---|---|---|---|
| schemas/canonicalization/digests/chains | executable validators, golden vectors, negative malformed inputs | artifact-class canonicalization contract WS-03b/c atau approved local suite compatibility | consumer boundary/copy/federated verifier acceptance |
| key epoch/custody catalog | monotonic external catalog model, adapter to existing public key metadata, no-secret hygiene | owner decision refs synthetic untuk fixtures; production D3 untuk real use | actual owner key generation/custody ceremony |
| witness transcript | schema, chain, evidence binding, validation | witness/owner policy fixture; production witness mode owner decision | physical witness ceremony and owner acceptance |
| domain-separated signatures | exact preimage registry, strict signature verification, wrong-domain negatives | existing Ed25519 helper/trust-anchor behavior | boundary/closure artifact implementation |
| artifact custody ledger | event schema, JSONL chain, relocation/backup/destruction invariants | artifact root/retention policy refs synthetic; XG-16/XG-17 owner policy for real production | native EM6/copy-forward artifact production and drills |
| verification reports | machine-checkable outcome/checks/failure codes, chain-head assertions, replication quorum floor | consumer check interfaces/fixtures plus external chain-head checkpoints/replica evidence | independent verifier acceptance in WS-03/WS-04 |
| negative drills | fixture executable coverage ND-01..ND-40 applicable | approved fixture harness | rehearsal/production evidence freshness |

Fixture/oracle boleh dibangun sebelum upstream artifact nyata. Production-shaped seal tetap STOP sesuai WS-03 §5.2 bila trusted fingerprint/custody/witness evidence nyata belum tersedia. Lebih keras lagi: karena WS-03 adversarial audit belum ditutup, adapter boundary/copy/federated yang dibangun di lane ini adalah contract fixture/provisional. Ia tidak boleh diklaim production integration atau XG closure sampai pending R4 amendment dan artifact-registry contract owner-approved menyelesaikan schema identity, artifact roles, sequencing, dan closure matrix.

## WORKSTREAM A — Canonical schemas dan golden vectors

0. HARD GATE: jangan implementasi apa pun sebelum independent review ulang READY-INTEGRATE. Setelah gate itu saja:
1. Implementasikan schema/type definitions dan strict validators untuk catalog, transcript, artifact custody event, dan verification report sesuai complete machine contract XG25-R4 runbook §5.2D; §5.2A/§5.2B/§5.2C adalah historical/contextual dan tidak boleh diimplementasikan sebagai merge-by-delta.
2. Implementasikan canonical JSON Lane-25 exact `kasir-sendiri-canonical-json-sha256-xg25-v1` sesuai runbook §5.2: UTF-16 key ordering, duplicate-preserving parser, Unicode scalar validity, escape table, integer-only number grammar/range, bigint rejection, resource budgets, byte-compare validation, no trailing newline pada single-object canonical bytes, dan JSONL LF-only framing. Jangan memakai helper exact-money legacy sebagai authority; adapter/compat shim hanya boleh setelah conformance vectors pass. Interoperability dengan archive `kasir-sendiri-canonical-json-sha256-v1` tetap fail-closed sampai upstream amendment.
3. Implementasikan integer UTC microseconds validation, lowercase hex digest validation, strict canonical base64 Ed25519 validation, bounded labels/strings, enum exact, no unknown critical fields, dan explicit optional/null semantics.
4. Golden vectors wajib: semua vector §5.2D.8 (UTF-16 astral ordering, control escapes), full unsigned/signed digest-identity vector §5.2D.3, previous-epoch vector v2, canonical ordering, Unicode scalar rejection, bigint rejection exact, absent-vs-null, duplicate keys, exponent/`-0`, malformed digest/base64/time/sequence, BOM/trailing newline/whitespace, wrong enum, oversized labels/depth/key length.
5. Implementasikan deterministic content id/content digest helper yang tidak memakai basename/path sebagai identity.

Negative tests: unknown schema/version/kind/action/outcome fail; malformed JSONL fail; sequence zero/negative/non-integer fail; digest uppercase/non-64 fail; signature non-canonical fail; timestamp turun dalam transcript invalid; missing required field fail.

## WORKSTREAM B — Custody catalog dan key epoch monotonicity

1. Implementasikan builder/parser/validator `signing-key-custody-catalog.v2` dengan `catalogSequence`, `previousCatalogDigest`, key epoch list, external fingerprint capture, policy refs, correction refs, digest computation, mandatory final-evidence signature object v2, incarnation/branch binding, dan key-copy state machine §5.2D.3.
2. Implementasikan epoch invariants: exactly-one-active per `(installationId,environment,evidence-signing)` untuk operational-pass/production signing; zero-active hanya parser-representable incident/maintenance state dengan owner decision/incident transcript sah dan selalu blocking; `epochOrdinal` monotonic no reuse, no overlapping active chain, no retired/compromised reactivation, no fingerprint reuse, compromise terminal, rotation witness linkage, valid-from/until transcript linkage.
3. Implementasikan adapter read-only dari database `backup_key_epochs`/CLI output non-secret ke catalog entry fixture. Adapter tidak membaca/membocorkan private key dan tidak mengubah key-management semantics existing.
4. Implementasikan environment separation validator: same fingerprint across fixture/rehearsal/production catalogs atau wrong-environment usage menghasilkan fail/quarantine.
5. Implementasikan catalog chain verifier yang mendeteksi rollback, fork, gap, overwrite, digest mismatch, correction silent-history, serta presented-vs-external chain-head mismatch/staleness sesuai §5.2D.4.

Negative tests: ND-03..ND-12, ND-25, ND-27, ND-33, ND-34, ND-37. Positive tests: genesis registration, legitimate rotation, retirement with historical verification, compromise followed by clean replacement, solo fixture environment separation.

## WORKSTREAM C — Witness transcript dan ceremony evidence

1. Implementasikan transcript builder/parser/validator dengan ceremony kinds, transcript sequence/previous digest chain, participant roles/presence, procedure digest, execution context, ordered steps, artifact refs, deviations, secret-scan result, witness mode, digest, mandatory final-evidence signature v2, owner-decision closure extract binding, incarnation/branch scope. Closure extract harus memakai field R4 exact `xg-decision-closure-v1` (`decisionDigestSha256`, `artifactDigestsSha256`, `ratifierName`, `ratifiedAtUtc`, `decisionScope/Expiry/Binding`, `blockingExceptions`, `closedAtUtc`) plus normalized machine scope/time fields runbook; bukan varian nama lokal.
2. Implementasikan ceremony state machine helpers untuk generation/capture/registration/export-use/signing/verification/rotation/retirement/compromise/relocation/backup/destruction/incident review. Helpers tidak menjalankan production ceremony; mereka membangun/menilai evidence.
3. Implementasikan witness gate: production memerlukan independent witness dengan controlled `attestationMethod` dan content-addressed `attestationArtifactRef`, atau owner-approved deviation reference/digest; bare participant label tidak cukup; fixture boleh `not-required-fixture`.
4. Implementasikan artifact/approval kind separation validation agar technical/economic approval tidak tertukar oleh transcript references.
5. Implementasikan transcript chain validator untuk missing previous digest, fork, reuse transcript id, timestamp inversion, artifact digest mismatch, missing step evidence, dan missing generation/capture linkage atau owner-approved generation-provenance deviation.

Negative tests: ND-09, ND-22, ND-23, ND-24, ND-26, ND-28, ND-30, ND-31, ND-32, ND-33, ND-36. Positive tests: generation+registration transcript chain, signing ceremony transcript, rotation chain, compromise incident transcript, owner-solo-deviation fixture explicitly approved.

## WORKSTREAM D — Domain-separated signer/verifier dan exact-money compatibility

1. Implementasikan registry domain labels exact dari runbook untuk custody catalog, transcript, artifact custody event, verification report. Implementasikan boundary labels authoritative sebagai constants read-only/consumer labels, bukan redefinition semantic baru.
2. Implementasikan preimage builder exact v2 `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash) || raw32(protectedMetadataDigest)` untuk evidence family baru. Protected metadata harus memuat signer label, key epoch, public/trusted fingerprint, signing time, transcript ref, payload hash, algorithm, dan domain sesuai §5.2D.3.
3. Implementasikan signer interface yang menerima private key hanya in-memory/owner-controlled invocation fixture, tidak pernah menulis key ke artifact/log/error. Tests memakai generated ephemeral keys.
4. Implementasikan verifier yang recompute root digest dan protected metadata digest, recompute fingerprint dari public key PEM/SPKI DER, membandingkan trusted external fingerprint, memvalidasi epoch/time/ceremony transcript binding, lalu verify Ed25519. Final evidence tanpa signature selalu invalid; strip/no-signature tidak pernah not-applicable. Urutan harus fail sebelum signature bila trust binding invalid.
5. Implementasikan compatibility adapter untuk exact-money operator evidence existing: validate audit action/object/payload shape, active epoch binding, recompute fingerprint, canonical object signature verification sesuai HEAD. Jangan menyebutnya boundary trust bundle dan jangan mengubah encoding/signature existing.
6. Implementasikan boundary trust bundle input adapter yang menghasilkan dan memvalidasi field mapping runbook §5.8 terhadap fixture boundary schema. Jika WS-03b/c schema implementation belum ada, gunakan contract fixture terpisah dan jangan klaim integration production.

Negative tests: ND-01, ND-02, ND-03, ND-13, ND-14, ND-15, ND-16, ND-29, ND-31, ND-32. Regression key-substitution model dari round 15 harus tetap gagal dalam adapter fixtures.

## WORKSTREAM E — Artifact custody ledger, relocation, backup, destruction

1. Implementasikan canonical JSONL writer/reader `artifact-custody-event.v2` dengan append-only sequencing, previous digest, event digest, chain head recompute, bounded storage/location/custodian labels, locator digest support, native evidence refs.
2. Implementasikan custody verifier untuk critical production actions dan fixture tagged-absent behavior.
3. Implementasikan relocation workflow evidence helper: pre-copy digest/byte count, destination verify, sidecar completeness, custody event, native relocation ref, source disposition pending owner/policy. Jangan implement generic file-copy production engine di lane ini bila itu milik copy-forward/EM6; lane ini menyediakan evidence contract/helper sempit.
4. Implementasikan backup/restore-verify event validation dan owner policy threshold binding. Threshold exact tetap input policy; jangan memilih angka owner. `replicate` bukan artifact action v2. Namun verification report wajib menilai replication availability floor XG-23 §5.2D.5: minimum dua independent verified copies, satu copy hanya DEGRADED/content-valid-degraded, zero fail-closed, corrupt copy quarantine/repair/full-hash verify, dan restore window owner-chosen.
5. Implementasikan destruction evidence validation: before artifact digest/byte size, owner approval, method enum/controlled text, actor/witness, residual scan summary, exceptions, closure. Canonical private-key-copy representation fixed: private-key copies **dikecualikan** dari `artifact-custody-event.v2`; validator artifact-event harus reject key-copy references, private-key hash/bytes, dan public fingerprint yang disalahgunakan sebagai content digest. Key-copy movement/backup/destruction hanya valid melalui transcript `subject.kind:"signing-key"` plus `copyLabel` dan update `custodyCopies[]` catalog.
6. Implementasikan adapter/reference validation untuk `em6-relocation-event/v1` fixture: event dapat direferensikan by digest; tidak mengubah schema EM6.

Negative tests: ND-18..ND-22, ND-35, ND-37, ND-38, ND-39, ND-40 dan artifact fork/content mismatch/sidecar missing/native ref mismatch. Positive tests: create→verify→relocate→backup→restore-verify→approve-destruction→destroy chain pada fixture artifact. `seal` adalah signing/boundary ceremony concern, bukan artifact-custody action v2.

## WORKSTREAM F — Verification report dan independent verifier

1. Implementasikan report builder/parser/validator dengan outcome exact, machine-readable failure codes, trusted fingerprint source class, catalog/trust bundle digests, incarnation/branch/verificationMode, catalog/transcript/custody chain-head assertions, replication quorums, secretScan object, verifier identity/version, checks, negative drill refs, digest, mandatory final-evidence signature.
2. Implementasikan independent verifier pipeline yang menjalankan check ordering konseptual runbook §7.4, tetapi serialize `checks[]` dalam canonical registry order §5.2D.6. Pipeline harus modular agar consumer semantic checks boundary/copy/EM6 dapat dimasukkan sebagai evidence inputs, bukan diimplementasikan ulang di lane ini.
3. Implementasikan trusted fingerprint source validation dengan enum exact runbook: hanya `owner-controlled-custody-record`, `write-protected-catalog`, `offsite-catalog`, atau `owner-controlled-other-approved` yang production-valid; `owner-controlled-other-approved` wajib owner decision ref/digest; source `artifact-root`, `database-under-verify`, unknown source, atau missing capture transcript tidak boleh pass untuk production/rehearsal production-shaped.
4. Implementasikan aggregation yang fail-closed dan deterministic sesuai §5.2D.6: outcome `pass` tidak pernah membawa failure reason; critical failure tidak pernah downgrade; `not-applicable` hanya dengan applicabilityProof exact; canonical-schema adalah satu-satunya cascade suppressor; `failureReasons` ordered unique.
5. Implementasikan stable failure-code registry exact runbook §5.2D.6, bukan kategori loose. Literal v2 wajib: `XG25_SCHEMA_INVALID`, `XG25_DIGEST_MISMATCH`, `XG25_TRUST_SOURCE_INVALID`, `XG25_FINGERPRINT_MISMATCH`, `XG25_EPOCH_INVALID`, `XG25_EPOCH_MONOTONICITY_FAIL`, `XG25_ENVIRONMENT_MISMATCH`, `XG25_WITNESS_INVALID`, `XG25_OWNER_DECISION_MISSING`, `XG25_OWNER_DECISION_INVALID`, `XG25_CATALOG_CHAIN_FAIL`, `XG25_CUSTODY_CHAIN_FAIL`, `XG25_ARTIFACT_CONTENT_MISMATCH`, `XG25_NATIVE_EVIDENCE_MISMATCH`, `XG25_POLICY_MISSING`, `XG25_POLICY_VIOLATED`, `XG25_DRILL_STALE`, `XG25_SECRET_SCAN_POSITIVE`, `XG25_DOMAIN_MISMATCH`, `XG25_SIGNATURE_INVALID`, `XG25_ZERO_ACTIVE_BLOCKED`, `XG25_COMPROMISED`, `XG25_FORK_QUARANTINED`, `XG25_KEY_COPY_REPRESENTATION_INVALID`, `XG25_TRUST_BUNDLE_BINDING_INVALID`, `XG25_OWNER_DECISION_REPLAYED`, `XG25_CHAIN_HEAD_STALE`, `XG25_SECRET_SCAN_INCOMPLETE`, `XG25_KEY_COPY_STATE_INVALID`, `XG25_REPLICATION_QUORUM_FAIL`, dan `XG25_REPLICATION_DEGRADED`. Unknown code/checkId/severity fail-closed; extension hanya lewat amendment versioned.

Negative tests: report outcome `pass-with-gaps` invalid; critical fail cannot be downgraded; missing trusted source fail; stale drill fail; missing signature never not-applicable; wrong-domain+missing-signature, stale-head+missing-signature, rollback+degraded-replication multi-defect vectors menghasilkan exact ordered primary codes; unknown/wrong-registry check severity, unknown checkId, unknown failureCode, wrong canonical check ordering, invalid applicabilityProof, dan non-null failureCode pada passing check semuanya invalid.

## WORKSTREAM G — Secret scan, redaction, dan fixture negative-drill harness

1. Implementasikan scanner/guard minimum untuk private key armor (`PRIVATE KEY`), seed/passphrase/credential patterns yang disepakati, environment variable names yang tidak boleh berisi value, dan accidental key-file embedding dalam evidence. Scanner tidak menyimpan hit mentah; simpan redacted fingerprint/location class saja. Scanner/ruleset harus digest-bound, recursive gzip/zip/tar depth maksimum 8 dengan expanded-byte budget 1 GiB, dan tidak boleh skip berdasarkan ukuran.
2. Implementasikan fixture canary secret yang memang harus terdeteksi plus positive control dan negative control digest-bound sesuai §5.2D.5; jangan memakai secret nyata. Public keys, signatures, hash hex, ordinary base64, dan compressed/encrypted/random bytes tidak boleh menjadi positive hanya karena entropy, tetapi opaque/encrypted/unknown binary tidak boleh diklaim clean.
3. Implementasikan negative drill harness machine-readable untuk ND-01..ND-40, termasuk exact coverage closure (`scannedRefs` exact required set, sorted, no missing/extra), `not-run`/`incomplete` failure semantics, dan final-report no-self-certify boundary. Setiap drill mencatat setup digest, mutation, expected failure code, actual outcome, pass/fail drill, environment `fixture`, dan artifact refs.
4. Drill harness harus deterministic, isolated, dan tidak membutuhkan production database/media/path.
5. Implementasikan regression positive controls agar legitimate rotation, relocation, backup, destruction, verification pass pada fixture setelah negative mutations dikembalikan.

## WORKSTREAM H — CLI/operator surface sempit bila scope owner mengizinkan

Bila owner dispatch mengizinkan operator surface, implementasikan CLI/operator commands yang sempit untuk:

1. validate custody catalog chain;
2. validate witness transcript chain;
3. append/verify artifact custody event pada fixture/rehearsal/evidence root yang sah;
4. verify evidence packet dan menulis verification report;
5. inspect/export non-secret public metadata dari existing key custody CLI/database untuk adapter.

CLI harus fail-closed tanpa secret, tidak menerima private key sebagai positional argument, tidak menulis private key ke stdout/stderr/audit/evidence, dan tidak mengklaim production validity. Bila scope CLI tidak dibuka, library/tests saja cukup; jangan menambah operator surface diam-diam.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete untuk scope yang dibuka:

1. Canonical schema golden vectors dan malformed input matrix pass.
2. Catalog genesis/register/rotate/retire/compromise positive lifecycle pass.
3. Exactly-one-active operational-pass, zero-active incident blocking, ordinal monotonicity, no fingerprint reuse, compromise terminal, no reactivation negative pass.
4. Environment separation fixture/rehearsal/production negative pass.
5. External fingerprint recompute/key substitution negative pass.
6. Domain separation wrong-label/wrong-payload/malformed signature negative pass.
7. Exact-money compatibility positive/negative adapter pass tanpa mengubah existing behavior.
8. Witness transcript complete positive pass; missing participant/step/artifact/witness approval negative pass.
9. Technical/economic approval separation negative pass.
10. Artifact custody chain positive lifecycle pass; gap/fork/rollback/content mismatch negative pass.
11. Key-copy movement/in-use-window/destruction evidence positive pass melalui transcript/catalog saja; artifact-event yang mencoba merepresentasikan key copy harus invalid; unaccounted copy, missing post-move check, private-key hash/bytes in evidence, fake fingerprint-as-content-digest, dan unclosed in-use window negative pass.
12. Relocation/backup/restore-verify/destruction evidence positive pass; missing event/digest/witness/residual scan negative pass.
13. EM6 relocation native reference fixture pass; missing/mismatch fail.
14. Verification report aggregation fail-closed pass; unknown outcome/severity/applicability proof fail; chain-head stale/fork dan replication degraded/quorum-negative pass.
15. Secret canary positive-detection, positive/negative control, exact coverage closure, recursive scan limits, dan incomplete/not-run failure pass; evidence final scan clean oleh scan scope yang sah.
16. ND-01..ND-40 applicable semuanya executable dan pass sebagai drill expectations.
17. Existing key custody/exact-money/trust-anchor regression tests tetap pass.
18. `npm run verify` hijau pada HEAD akhir.

## Acceptance criteria

Lane selesai hanya bila semua benar untuk scope yang dibuka Patrick:

- schema dan evidence contract machine-checkable, versioned, strict, dan canonical;
- fixture/rehearsal/production separation executable dan negative-tested;
- custody catalog monotonicity/epoch lifecycle/rotation/compromise terbukti pada fixtures;
- trusted fingerprint external source model tidak dapat digantikan artifact/database source;
- witness transcript dan artifact custody ledger memiliki chain/digest/invariant yang diverifikasi independent;
- domain-separated signer/verifier aman terhadap wrong-domain/wrong-payload/key-substitution fixtures;
- relocation/backup/destruction evidence binding terbukti pada fixture artifacts;
- verification report tidak dapat memberi `pass` saat critical check fail, signature final absent/stripped, chain head stale, replication quorum production degraded/unavailable, atau secret scan not-run/incomplete;
- negative drills ND-01..ND-40 applicable ada dan pass sebagai expected failures, tetapi hanya setelah independent recompute vector byte-exact admissible menurut §5.2D.9; implementation tidak boleh self-certify oracle;
- tidak ada private key/secret material pada repo, artifacts, logs, errors, tests, transcripts, atau evidence reports;
- docs yang diubah hanya implemented truth dan disetujui scope;
- `npm run verify` PASS;
- tidak ada klaim production GO, owner approval, atau production ceremony completion.

## DELIVERABLES

Modules/tests untuk workstreams A–H sesuai scope yang dibuka; golden vectors dan fixture evidence reports committed bila sesuai convention; negative drill matrix executable; adapter docs kecil implemented-truth bila diperlukan; ringkasan akhir per workstream (`closed/partially closed/not closed`) dengan command verification; `npm run verify` PASS pada HEAD akhir.

## STOP CONDITIONS

Berhenti dan laporkan bila freeze belum dibuka; owner scope/sequencing tidak jelas; repo/remote/anchor salah; schema authority berkonflik; WS-03/R4 artifact-registry contract yang dibutuhkan belum ada tetapi lane diminta mengklaim downstream integration; production key ceremony diminta; implementation memerlukan private key/secret di repo/test/log; owner policy yang diperlukan untuk production semantics belum ada dan lane diminta mengisinya; existing key custody behavior perlu dilonggarkan; domain/canonicalization boundary tidak kompatibel; artifact native contracts EM6/copy-forward berubah tanpa amendment; negative drill tidak dapat membuktikan expected failure; secret scan tidak dapat diandalkan; atau `npm run verify` gagal karena regression luar scope yang tidak dapat diisolasi aman. STOP juga bila external chain-head checkpoint/owner-decision closure extract/replica evidence yang dibutuhkan contract v2 tidak tersedia untuk production-shaped validation, atau bila executable release hard-gate XG-25 diminta diklaim sebelum registry/check implementation benar-benar ada dan exit-nonzero pada critical failure.
