# Lane 28 — implementation artifact registry lintas-desain setelah ratifikasi R4/R5

Kamu lane implementation `post-migration-28-artifact-registry-implementation` untuk repo `kasir-sendiri`. Lane ini **blocked**. Prompt ini bukan implementation authorization. Lane hanya boleh mulai setelah owner secara eksplisit meratifikasi amendment R4/R5, menyelesaikan/mengesampingkan upstream conditional dependencies yang relevan melalui artifact ratified, dan membuka freeze implementation untuk lane ini.

Semantic authority bila ratifikasi terjadi:

1. `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` versi yang owner ratifikasi;
2. `docs/ops/cross-design-artifact-registry-v1-2026-12.md` versi yang owner ratifikasi;
3. owner decision record untuk `ODG-P0-01`, `ODG-EM6-01`, `ODG-ORD-01`, serta owner gates lama yang masih applicable;
4. dokumen desain upstream WS-01/WS-02/WS-03b/c/d/e yang direferensikan R4;
5. versi ratified atau correction-scoped dari `docs/ops/exact-lineage-migration-design-2026-12.md`, `docs/reviews/exact-lineage-contract-r1-2026-12.md`, `docs/ops/signing-trust-custody-runbook-2026-12.md`, `docs/reviews/signing-trust-custody-r1-2026-12.md`, `docs/reviews/ws01-streaming-contract-r1-2026-12.md`, `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`, `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md`, `docs/ops/partition-closure-registry-executable-spec-2026-12.md`, `docs/reviews/partition-registry-spec-r1-2026-12.md`, `docs/ops/em7plus-scale-redesign-2026-12.md`, `docs/reviews/em7plus-scale-contract-r1-2026-12.md`, `docs/ops/artifact-cas-retention-contract-2026-12.md`, `docs/reviews/artifact-cas-retention-r1-2026-12.md`, owner packet R4/amendments yang applicable, lane prompts 24/25/27 yang relevan, serta `docs/reviews/migration-test-contract-coverage-2026-12.md` bila ada pada branch implementation.

Bila prompt ini konflik dengan authority ratified, STOP dan minta amendemen. Jangan memilih sendiri.

## PRECONDITION KERAS — semua wajib sebelum `src/` disentuh

1. Patrick/owner secara eksplisit:
   - membuka freeze implementation untuk Lane 28;
   - meratifikasi atau mengamendemen R4 dan artifact registry;
   - memutuskan `ODG-P0-01` exact option;
   - memutuskan `ODG-EM6-01` exact option;
   - memutuskan `ODG-ORD-01` exact option untuk tables/reports yang evidence knowledge ordering-nya insufficient;
   - menetapkan sequencing Lane 28 terhadap Lane 19/20/21/23 dan lane WS-04 rehearsal;
   - menetapkan compatibility treatment untuk artifact lama/synthetic fixtures;
   - meratifikasi atau mengamendemen koordinasi XG-22/XG-25/WS-01/WS-04 dalam registry, termasuk `exact-federation-migration-input.v1` sebagai `migrationArtifactSha256`, de-registration `exact-genesis-binding.v1`, canonicalization domain separation, detached exact envelope dengan `payloadBytes` decimal byte count, first-write-proof closed `proofPhase` atau split yang owner pilih, WS-01 remediated owner-correction canonical byte contract termasuk final integrated eligibility/exact-existing precedence correction, tiga WS-04 exact rehearsal artifact schemas yang explicitly blocked sampai taxonomy final remediation upstream terintegrasi/diratifikasi, registry currency/invalidation v3 (row model/contextScopes/family map) dan revalidation artifact sesuai section 0B, custody controlled vocabulary atau split/family amendment final, `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE`, dan deferred/conditional surfaces owner-packet/CAS/EM7+/WS-04 non-exact roles/partition `tableBindings[]`;
   - menetapkan sequencing Lane 28 terhadap Lane 24 exact lineage, Lane 25 signing/trust custody, WS-01/WS-02 streaming implementation, WS-04 rehearsal, dan lane CAS/EM7+ masa depan sehingga tidak ada duplicate schema authority.
2. Tanpa seluruh precondition itu: **STOP**. Jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
3. Verifikasi repository dan remote sesuai prosedur program. Salah repo/remote => STOP.
4. Baca `AGENTS.md`; invoke skill lifecycle relevan. Implementation serial dan TDD red-green-refactor. Satu writing implementation context; tidak ada parallel write subagent.
5. Sebelum coding baca lengkap versi ratified R4/registry dan dokumen wajib upstream: copy-forward engine, archive cutoff boundary/baseline, federated reporting bridge, EM6 streaming redesign, WS-01 scale-cost fix dan WS-01 streaming contract, adversarial R3, drift audit yang relevan, exact-lineage migration design/review, signing-trust custody runbook/review, WS-04 rehearsal design/review, partition executable spec/review bila applicable, EM7+/CAS documents hanya sebagai context correction-scoped bila applicable, dan migration test contract coverage bila ada.
6. Jangan menambah dependency baru tanpa owner approval tertulis. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau atau exact failure machine-readable dilaporkan.

## Misi setelah unblock

Implementasikan machine-checkable artifact identity, envelope, validator, producer/consumer binding, negative substitution tests, registry currency/revalidation guard, dan XG closure matrix sesuai registry ratified, termasuk koordinasi exact federation XG-22, signing/trust custody XG-25, WS-01 owner-correction artifact identity, dan tiga WS-04 exact rehearsal artifact schemas pada level identity/envelope/reference. Conditional/deferred rows dalam registry hanya boleh diimplementasikan bila revalidation/owner-ratified remediation mengangkat state mereka menjadi exact; bila tidak, validator harus fail-closed. Misi ini bukan implementation Lane 24 migration installer, bukan Lane 25 custody operations, bukan WS-01/WS-02 streaming workspace, bukan WS-04 rehearsal executor, dan bukan production migration GO; ia membuat artifact contract executable dan auditable.

Deliverables implementation yang diharapkan bila owner membuka lane:

1. canonical artifact envelope/types/parser/serializer untuk JSON dan JSONL profiles;
2. artifact identity registry data/generated constants dengan schema-role-filename-mediaType exact plus registry currency v3/dependency-manifest/revalidation validator untuk machine contract section 0A+0B termasuk artifactRowModel/contextScopes/custodyToCurrencyFamilyMap, termasuk conditional/deferred fail-closed behavior;
3. environment/snapshot/evidence-class binding validator;
4. digest/reference resolver content-addressed, termasuk logical uncompressed digest versus compressed transport digest;
5. temporal wire validator `crossdesign-temporal-wire.v1` dan golden vectors;
6. baseline input boundary proof validator;
7. baseline oracle pair, row partition summary+rows pair, movement ordinal summary+rows pair validator;
8. archive-only complement proof-level/set-difference validator;
9. bridge readiness-vs-production evidence validators dengan negative substitution;
10. report constraint proof AST/parser/verifier hooks;
11. control export/pre-drop digest validator;
12. exact federation artifact identity/envelope validators untuk `exact-federation-writepath-registry.v1`, `exact-federation-migration-input.v1`, `exact-federation-migration-authorization.v1`, `exact-federation-migration-report.v1`, `exact-federation-first-write-proof.v1`, `exact-federation-activation.v1`, `exact-federation-oracle-report.v1`, dan `exact-federation-artifact-envelope.v1` pada level schema/binding/digest — bukan migration installer/oracle semantic implementation Lane 24;
13. signing/trust custody artifact identity validators untuk `kasir-sendiri.signing-key-custody-catalog.v1`, `kasir-sendiri.signing-key-ceremony-transcript.v1`, `kasir-sendiri.artifact-custody-event.v1`, dan `kasir-sendiri.signing-trust-verification-report.v1` pada level schema/binding/digest/domain, termasuk recognition atas implementation-exact nested object contract upstream tanpa mengimplementasikan custody operations Lane 25;
14. WS-01 `movement_cost_owner_corrections` artifact wire/identity validator untuk canonical bytes, hash binding, ordering/scalar wire rules, sparse provenance interaction, plus interface/hook contract untuk domain lookup dan fail-closed unused correction — bukan WS-01/WS-02 streaming workspace atau ingestion implementation;
15. WS-04 validators untuk `ws04-rehearsal-run-manifest.v1`, `ws04-rehearsal-deviation-log.v1`, dan `ws04-report-oracle-reconciliation.v1` pada level schema/binding/environment/artifact references — bukan WS-04 rehearsal executor;
16. EM6 mode validator sesuai owner choice boundary-aware atau partition-agnostic + downstream verifier;
17. XG closure matrix parser/validator dan evidence-state machine;
18. test/golden-vector suite positive-negative lengkap;
19. integration documentation/machine-readable fixture manifest yang dibutuhkan owner packet.

## Keputusan yang tidak boleh dilanggar

1. **R4 candidate tidak authoritative sebelum ratifikasi.** Jangan implementasi dari dokumen candidate tanpa owner unfreeze.
2. **Tidak ada owner decision oleh agent.** ODG-P0/EM6/ORD dan threshold production tetap owner. Implementation memakai decision record; absent => fail-closed/STOP.
3. **Tidak ada production GO claim.** Passing tests hanya implementation evidence.
4. **Schema identity exact.** `.jsonl` bukan bagian `artifactSchema`; manifest bervolume besar memakai summary+rows pair sesuai R4. Compatibility translation harus explicit/versioned.
5. **Digest non-circular.** `artifactContentId` tidak pernah embedded dalam payload yang di-digest sebagai self-reference. `migrationArtifactSha256` hanya digest canonical payload `exact-federation-migration-input.v1`; final report/closure/activation/wrapper tidak pernah substitute.
6. **Environment tidak substitutable.** Fixture/rehearsal/readiness tidak pernah menjadi production evidence.
7. **Ordering family tidak dicampur.** Physical canonical-key ordering tidak menjadi economic/knowledge ordering.
8. **Late-backdated tidak dihapus.** `(partition,reasonCode)` menentukan effect exactly-once.
9. **Fail-closed.** Unknown schema/version/role/environment/type confusion/digest mismatch/insufficient proof tidak pernah warning-only.
10. **Freeze data production.** Validator tidak menulis production legacy/archive; rehearsal copy handling mengikuti owner data-protection policy.

## Order implementation wajib setelah unblock

1. **Contract skeleton dan golden tests.** Types, parser, canonical JSON/JSONL untuk `kasir-sendiri` default/boundary domain dan report-federation domain sebagai profile terpisah, temporal vectors, schema identity/type-confusion negative tests. Tidak boleh ada satu flag global yang diam-diam mencampur dialect canonicalization.
2. **Registry data model.** Machine-readable registry generated dari ratified document atau single source yang owner approve; drift test membuktikan docs/code sinkron, termasuk parsing currency/invalidation v3 block, dependency digest/path validation, revalidation artifact binding, normalization states, dan fail-closed saat trigger/family applicability tidak sesuai.
3. **Envelope/reference/digest resolver.** Content id, payload/transport digest separation, role/environment/snapshot binding, signature envelope integration test doubles.
4. **Temporal/boundary artifacts.** `P0/H` typed vector validation, baseline input boundary proof, oracle pair.
5. **Copy artifact validators.** Selection/resolver/mutable/dependency/copy-plan schema binding lalu row partition/lineage/ordinal/complement/highwater/idempotency/attachment/finalization/control export.
6. **EM6/genesis-input validators.** Mode owner-ratified, input inventory mode fields, downstream partition verifier bila applicable, exact federation migration input/authorization/report binding, first-write/activation/oracle identity validation.
7. **Custody validators.** Catalog/transcript/custody-event/verification-report schema shapes sesuai nested object contract upstream, optional-absent-vs-null rules, sequence/digest chains, signature domain labels/preimage, closed failure-code/checkId recognition, action endpoint matrix, key-copy representation exclusion, secret-absence checks, trusted-fingerprint source-class validation.
8. **WS-01/WS-04 artifact validators.** Owner-correction canonical byte/hash/ordering/wire validation plus domain-lookup hook contract serta WS-04 manifest/deviation/oracle evidence validation dengan rehearsal-vs-production substitution negatives. Jangan mengimplementasikan streaming workspace/ingestion, measurement harness, copy rehearsal executor, atau oracle query engine di lane ini.
9. **Bridge/report validators.** Readiness/production evidence separation, projection manifest references, report constraint AST, negative route substitution.
10. **XG matrix.** Parser, applicability rules, evidence-state transitions, artifact refs/digests, owner witness refs, illegal promotion negative tests.
11. **Integration fixtures.** Contract fixture, readiness rehearsal-shaped fixture, negative substitution matrix; label evidence class exact.
12. **Scale/memory guards.** Streaming validators untuk JSONL large artifacts; tidak ada `.all()`/Map total rows pada hot path.
13. **Final integration review.** Dokumentasikan artifact coverage matrix, owner decisions consumed, unresolved gaps, deferred correction surfaces, registry currency state, dan verification evidence.

## Test plan minimum

1. Canonical JSON golden vectors, duplicate key reject, non-finite reject, bigint decimal string, invalid UTF-8/text byte behavior.
2. Temporal golden positive/negative R4 termasuk exact vector digest, one microsecond before/after, `E0Utc` mismatch, scalar `P0/H` reject.
3. Schema identity: `.jsonl` suffix reject, `baseline-artifact.v1` alias reject, wrong filename tidak fatal bila content id benar tetapi wrong schema/role fatal, basename collision tidak authoritative.
4. Environment binding: fixture-as-production, rehearsal-as-production, readiness-as-production, wrong snapshot/installation/database/incarnation fail.
5. Summary+rows pair: missing rows stream, digest mismatch, duplicate/missing row, ordinal gap/collision fail.
6. Baseline proof: unsigned/inferred `P0`, writer-gap evidence missing, `P0/H` equality claim false fail.
7. Effect semantics: represented baseline zero effect, unrepresented late-backdated exactly once, reference zero effect, partition-only consumer fail.
8. Complement: row-key stream required tetapi absent fail; aggregate/row substitution fail; set difference mismatch fail.
9. Namespace: `ARCHIVE_ONLY` di partition dan `ARCHIVE_ONLY_DETAIL` di reportRoute fail.
10. EM6 mode: boundary-aware missing inputs fail; partition-agnostic claiming boundary correctness fail; downstream verifier absent fail bila mode memilihnya.
11. Control evidence: export missing table/row, pre-drop digest mismatch, illegal post-drop resume fail.
12. Genesis: closure-attestation/final-report/first-write-derived genesis circular input fail; legacy `exact-genesis-binding.v1` parallel root fail; first write before valid migration input/report/activation chain fail.
13. Exact federation: wrong canonicalization domain, migration report substituted for input, wrapper digest substituted for payload digest, embedded/inline payload envelope, `payloadBytes` byte-count mismatch, missing authorization, expired/wrong-window authorization, private key/secret present, oracle fixture-as-production promotion fail; first-write `proofPhase` absent/unknown atau rehearsal proof substituted as production first-write/closure evidence fail.
14. Custody: catalog sequence/fingerprint rollback, wrong previous-epoch digest formula/golden vector, multiple/zero active production epoch pass, bare-label witness, artifact custody content mismatch, malformed JSONL framing/digest, wrong action endpoint matrix, private-key copy as artifact event/fingerprint-as-content-digest (`XG25_KEY_COPY_REPRESENTATION_INVALID`), unknown/wrongly ordered checkId or failureCode, non-null failureCode pada passing check, wrong signature domain/preimage/base64, `pass-with-gaps`, artifact-root/database-under-verify trusted source pass fail.
15. WS-01 owner corrections: generic registry-envelope field injection reject sebagai unknown field, noncanonical whitespace/key order/trailing newline, unsorted `10` sebelum `2`, duplicate movementId, leading-zero/noncanonical scalar, hash mismatch, malformed timestamp/window/owner decision binding, provenance sparse-key leakage, dan unused-correction hook outcome menghasilkan shaped `owner_correction_use_accounting_failed` fail; deep unknown movement/wrong item/already exact/not repair candidate serta exact-existing physical-cost precedence diuji lewat contract fixture/mock interface sesuai final ratified WS-01 round-3 contract, bukan dengan mengimplementasikan WS-01 ingestion lane di sini dan bukan dengan menebak precedence dari candidate registry ini.
16. WS-04: absent deviation log tidak boleh diartikan zero deviations; owner-pending deviation tanpa written disposition fail; invalidating accepted deviation tidak mencuci evidence; rehearsal manifest/oracle dipromosikan sebagai production fail; locatorHint substitution for content identity fail.
17. Registry currency v3: dependency digest/path mismatch, revalidation artifact absent/mismatch, semantic movement declared, conditional/deferred family diminta sebagai authoritative, self-exemption diperluas ke amendment lain, atau trigger invalidation diabaikan harus fail-closed; provenance pin atau commit/status-only movement tidak boleh diperlakukan sebagai proof of freshness. Machine consumption end-to-end wajib dibuktikan tanpa prose judgement: resolusi row→family→normalizationState dari artifactRowModel, evaluasi conditional-deferred fail-closed, validasi revalidation artifact positive RV-P1/negative RV-N1..N10, dan XG-22 activation/proof reference `firstWriteProofRef` consistency termasuk phase discrimination.
18. Constraint proof: absent proof defaults crossing; endpoint/filter/proof substitution fail; free-form SQL/JS AST reject.
19. XG: illegal state promotion, missing owner witness for not-applicable, artifact ref tanpa digest/environment, duplicate gate id fail.
20. Kill/resume/scale harness untuk streaming validators pada row partition/ordinal/lineage/control export/artifact custody event besar.
21. `npm run verify` hijau.

## Acceptance criteria lane — bukan GO

Lane hanya implementation-complete bila:

- seluruh deliverables di atas implemented dan covered tests;
- registry/docs/code sinkron menurut drift test;
- negative substitution matrix pass;
- contract fixture dan rehearsal-shaped evidence diberi label exact;
- tidak ada owner decision yang diisi agent;
- tidak ada klaim production readiness/GO;
- `npm run verify` hijau;
- final review menyatakan residual dependency pada owner production evidence, rehearsal production copy, WS-04 gates/executor/remediation taxonomy final, WS-01/WS-02 streaming implementation dan owner-correction correction final, Lane 24 exact-lineage semantic implementation, Lane 25 custody operations/remediation implementation, artifact-CAS retention/lifecycle/dependency-order gate, owner-packet machine artifacts, EM7+ proposal formats, WS-04 non-exact roles, dan partition `tableBindings[]`.

## Out of scope keras

Jangan mengubah migration economics, partition semantics, conversion semantics, owner thresholds, signing custody operations, exact federation installer/runtime mutation semantics, atau production runtime write path hanya untuk membuat registry pass. Lane 28 tidak mengimplementasikan Lane 24/25, WS-01/WS-02 streaming workspace, WS-04 rehearsal executor, CAS/retention engine, atau EM7+ scale migration; ia hanya membuat shared artifact identity/validation substrate sesuai ratified registry. Jangan mengedit R4/registry authority tanpa owner amendment lane terpisah. Jangan push. Jangan menandai XG production-verified tanpa production evidence nyata.
