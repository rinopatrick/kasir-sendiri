# Lane 28 — implementation artifact registry lintas-desain setelah ratifikasi R4

Kamu lane implementation `post-migration-28-artifact-registry-implementation` untuk repo `kasir-sendiri`. Lane ini **blocked**. Prompt ini bukan implementation authorization. Lane hanya boleh mulai setelah owner secara eksplisit meratifikasi amendment R4 dan membuka freeze implementation untuk lane ini.

Semantic authority bila ratifikasi terjadi:

1. `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` versi yang owner ratifikasi;
2. `docs/ops/cross-design-artifact-registry-v1-2026-12.md` versi yang owner ratifikasi;
3. owner decision record untuk `ODG-P0-01`, `ODG-EM6-01`, `ODG-ORD-01`, serta owner gates lama yang masih applicable;
4. dokumen desain upstream WS-01/WS-02/WS-03b/c/d/e yang direferensikan R4.

Bila prompt ini konflik dengan authority ratified, STOP dan minta amendemen. Jangan memilih sendiri.

## PRECONDITION KERAS — semua wajib sebelum `src/` disentuh

1. Patrick/owner secara eksplisit:
   - membuka freeze implementation untuk Lane 28;
   - meratifikasi atau mengamendemen R4 dan artifact registry;
   - memutuskan `ODG-P0-01` exact option;
   - memutuskan `ODG-EM6-01` exact option;
   - memutuskan `ODG-ORD-01` exact option untuk tables/reports yang evidence knowledge ordering-nya insufficient;
   - menetapkan sequencing Lane 28 terhadap Lane 19/20/21/23 dan lane WS-04 rehearsal;
   - menetapkan compatibility treatment untuk artifact lama/synthetic fixtures.
2. Tanpa seluruh precondition itu: **STOP**. Jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
3. Verifikasi repository dan remote sesuai prosedur program. Salah repo/remote => STOP.
4. Baca `AGENTS.md`; invoke skill lifecycle relevan. Implementation serial dan TDD red-green-refactor. Satu writing implementation context; tidak ada parallel write subagent.
5. Sebelum coding baca lengkap versi ratified R4/registry dan dokumen wajib upstream: copy-forward engine, archive cutoff boundary/baseline, federated reporting bridge, EM6 streaming redesign, WS-01 scale-cost fix, adversarial R3, dan drift audit yang relevan.
6. Jangan menambah dependency baru tanpa owner approval tertulis. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau atau exact failure machine-readable dilaporkan.

## Misi setelah unblock

Implementasikan machine-checkable artifact identity, envelope, validator, producer/consumer binding, negative substitution tests, dan XG closure matrix sesuai registry ratified. Misi ini bukan membuat production migration GO; ia membuat artifact contract executable dan auditable.

Deliverables implementation yang diharapkan bila owner membuka lane:

1. canonical artifact envelope/types/parser/serializer untuk JSON dan JSONL profiles;
2. artifact identity registry data/generated constants dengan schema-role-filename-mediaType exact;
3. environment/snapshot/evidence-class binding validator;
4. digest/reference resolver content-addressed, termasuk logical uncompressed digest versus compressed transport digest;
5. temporal wire validator `crossdesign-temporal-wire.v1` dan golden vectors;
6. baseline input boundary proof validator;
7. baseline oracle pair, row partition summary+rows pair, movement ordinal summary+rows pair validator;
8. archive-only complement proof-level/set-difference validator;
9. bridge readiness-vs-production evidence validators dengan negative substitution;
10. report constraint proof AST/parser/verifier hooks;
11. control export/pre-drop digest validator;
12. exact genesis binding validator;
13. EM6 mode validator sesuai owner choice boundary-aware atau partition-agnostic + downstream verifier;
14. XG closure matrix parser/validator dan evidence-state machine;
15. test/golden-vector suite positive-negative lengkap;
16. integration documentation/machine-readable fixture manifest yang dibutuhkan owner packet.

## Keputusan yang tidak boleh dilanggar

1. **R4 candidate tidak authoritative sebelum ratifikasi.** Jangan implementasi dari dokumen candidate tanpa owner unfreeze.
2. **Tidak ada owner decision oleh agent.** ODG-P0/EM6/ORD dan threshold production tetap owner. Implementation memakai decision record; absent => fail-closed/STOP.
3. **Tidak ada production GO claim.** Passing tests hanya implementation evidence.
4. **Schema identity exact.** `.jsonl` bukan bagian `artifactSchema`; manifest bervolume besar memakai summary+rows pair sesuai R4. Compatibility translation harus explicit/versioned.
5. **Digest non-circular.** `artifactContentId` tidak pernah embedded dalam payload yang di-digest sebagai self-reference.
6. **Environment tidak substitutable.** Fixture/rehearsal/readiness tidak pernah menjadi production evidence.
7. **Ordering family tidak dicampur.** Physical canonical-key ordering tidak menjadi economic/knowledge ordering.
8. **Late-backdated tidak dihapus.** `(partition,reasonCode)` menentukan effect exactly-once.
9. **Fail-closed.** Unknown schema/version/role/environment/type confusion/digest mismatch/insufficient proof tidak pernah warning-only.
10. **Freeze data production.** Validator tidak menulis production legacy/archive; rehearsal copy handling mengikuti owner data-protection policy.

## Order implementation wajib setelah unblock

1. **Contract skeleton dan golden tests.** Types, parser, canonical JSON/JSONL, temporal vectors, schema identity/type-confusion negative tests.
2. **Registry data model.** Machine-readable registry generated dari ratified document atau single source yang owner approve; drift test membuktikan docs/code sinkron.
3. **Envelope/reference/digest resolver.** Content id, payload/transport digest separation, role/environment/snapshot binding, signature envelope integration test doubles.
4. **Temporal/boundary artifacts.** `P0/H` typed vector validation, baseline input boundary proof, oracle pair.
5. **Copy artifact validators.** Selection/resolver/mutable/dependency/copy-plan schema binding lalu row partition/lineage/ordinal/complement/highwater/idempotency/attachment/finalization/control export.
6. **EM6/genesis validators.** Mode owner-ratified, input inventory mode fields, downstream partition verifier bila applicable, exact genesis binding.
7. **Bridge/report validators.** Readiness/production evidence separation, projection manifest references, report constraint AST, negative route substitution.
8. **XG matrix.** Parser, applicability rules, evidence-state transitions, artifact refs/digests, owner witness refs, illegal promotion negative tests.
9. **Integration fixtures.** Contract fixture, readiness rehearsal-shaped fixture, negative substitution matrix; label evidence class exact.
10. **Scale/memory guards.** Streaming validators untuk JSONL large artifacts; tidak ada `.all()`/Map total rows pada hot path.
11. **Final integration review.** Dokumentasikan artifact coverage matrix, owner decisions consumed, unresolved gaps, dan verification evidence.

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
12. Genesis: closure-attestation-derived genesis circular input fail; first write before binding fail.
13. Constraint proof: absent proof defaults crossing; endpoint/filter/proof substitution fail; free-form SQL/JS AST reject.
14. XG: illegal state promotion, missing owner witness for not-applicable, artifact ref tanpa digest/environment, duplicate gate id fail.
15. Kill/resume/scale harness untuk streaming validators pada row partition/ordinal/lineage/control export besar.
16. `npm run verify` hijau.

## Acceptance criteria lane — bukan GO

Lane hanya implementation-complete bila:

- seluruh deliverables di atas implemented dan covered tests;
- registry/docs/code sinkron menurut drift test;
- negative substitution matrix pass;
- contract fixture dan rehearsal-shaped evidence diberi label exact;
- tidak ada owner decision yang diisi agent;
- tidak ada klaim production readiness/GO;
- `npm run verify` hijau;
- final review menyatakan residual dependency pada owner production evidence, rehearsal production copy, dan WS-04 gates.

## Out of scope keras

Jangan mengubah migration economics, partition semantics, conversion semantics, owner thresholds, signing custody, atau production runtime write path hanya untuk membuat registry pass. Jangan mengedit R4/registry authority tanpa owner amendment lane terpisah. Jangan push. Jangan menandai XG production-verified tanpa production evidence nyata.
