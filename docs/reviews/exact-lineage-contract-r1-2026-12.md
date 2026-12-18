# Exact lineage contract R1 — traceability dan adversarial review — 2026-12

Tanggal: 2026-12
Lane: `plan-exact-lineage-migration-contract`
Repo/worktree: `kasir-sendiri`, branch `x/plan-exact-lineage-migration-contract`
Base/anchor terverifikasi: `5c9cc5f7d8c181d621c17f584081702105c21aa3`
Design authoritative lane ini: `docs/ops/exact-lineage-migration-design-2026-12.md`
Lane implementation prompt masa depan: `lane-prompts/post-migration/24-exact-lineage-migration.md`

Status: **docs-only contract review; bukan owner authorization; bukan implementation-ready claim; bukan operational cutover GO; bukan production migration GO**.

## 1. Scope dan batas perubahan

Lane ini hanya menambahkan tiga dokumen yang diberi mandat:

1. `docs/ops/exact-lineage-migration-design-2026-12.md`;
2. `lane-prompts/post-migration/24-exact-lineage-migration.md`;
3. `docs/reviews/exact-lineage-contract-r1-2026-12.md`.

Freeze ditegakkan: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Review ini adalah traceability/adversarial design review r1, bukan independent implementation review dan bukan bukti bahwa implementation ada.

Authority yang dibaca dan dijadikan batas:

- `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` sebagai cross-design authority;
- `docs/ops/federated-reporting-bridge-design-2026-12.md` dan amendments R3 sebagai consumer exact contract;
- `docs/ops/copy-forward-engine-design-2026-12.md` dan amendments R3 sebagai producer artifact contract;
- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` dan boundary amendment R2;
- `docs/ops/post-migration-sequencing-plan.md` serta owner/program R2 materials untuk gate boundaries;
- implementation facts current pada `src/db/schema.ts`, `src/identity/audit.ts`, production migration CLI, dan write-path inventory statis.

## 2. Requirement traceability

| Requirement XG-22 | Lokasi contract | Disposition r1 |
|---|---|---|
| `federation_mutation_ledger` | design §4.1, mutation semantics, §5.3 digest formulas, §8 write coverage | **closed spec / implementation pending** |
| `federation_lineage` | design §2.2–2.3, §4.2, §9 companion consumption | **closed spec / implementation pending** |
| `federation_audit_chain` | design §4.3, §5.3 audit digest formulas, §8.4 audit-only boundary | **closed spec / implementation pending** |
| ordinal allocator | design §4.4, §7.1–7.2 | **closed spec / implementation pending** |
| first-write no-reuse proof | design §7.2–7.3, fixture XL-F04/F07, negative matrix | **closed spec / implementation pending** |
| complete write-path coverage | design §8.1–8.4, registry schema, static+dynamic oracle | **closed spec / implementation pending** |
| runtime migration authorization | design §3 input gate, §6 state machine, §11 authorization/permission | **closed spec / owner gate open** |
| origin class `EXACT_NEW` | design §2.1–2.3, §4.2 checks | **closed spec / implementation pending** |
| lineage companion consumption | design §3 hard inputs, §6.2 INSTALLING, §9 fail-closed rules | **closed spec / upstream artifact dependency open** |
| backfill/rehearsal fixture | design §12 XL-F01..XL-F12 | **closed spec / implementation pending** |
| crash/idempotency semantics | design §4.5 control plane, §10 crash matrix | **closed spec / implementation pending** |
| permission/approval boundaries | design §11.1–11.3 | **closed spec / owner gate open** |
| logical DDL | design §4.1–4.6 | **closed spec / schema-version allocation open** |
| canonical hash/wire representation | design §5.1–5.4 | **closed spec / implementation pending** |
| negative tests | design §13; prompt section 7/12 | **closed spec / implementation pending** |
| acceptance oracle | design §14; prompt Slice J | **closed spec / implementation pending** |
| migration-time vs runtime post-cutover separation | design §2, §4.2, §6.3, §14 | **closed spec / implementation pending** |
| tidak memutuskan owner authorization | design §0, §11.3, §17; review §6 | **closed boundary** |

“Closed spec” berarti requirement diberi rule machine-checkable pada level dokumen. Ini **tidak** berarti implementation ada, tests pass, artifact production tersedia, atau owner gate terbuka.

## 3. Contract clarifications/amendments yang diperkenalkan design

Item berikut adalah keputusan desain downstream XG-22. Mereka tidak mengedit upstream documents; bila upstream consumers/producers menolak salah satunya, lane implementation harus STOP untuk amendment lintas workstream.

| ID | Clarification | Alasan |
|---|---|---|
| XL-AM-01 | `migrationArtifactSha256` dalam `exactGenesisDigest` adalah digest immutable `exact-federation-migration-input.v1`, bukan final migration report. | Menghindari circularity: final report baru ada setelah genesis. |
| XL-AM-02 | Migration-time copied rows tidak menghasilkan per-row mutation ledger entries; semuanya refer ke genesis sequence 1 melalui lineage `install_mode='MIGRATION_COPY'`. | Mencegah copied rows lama terlihat sebagai runtime post-cutover writes dan mencegah ledger inflation semu. |
| XL-AM-03 | Satu physical report-relevant row = satu logical fact identity. Aggregate/detail tidak berbagi identity; relasi memakai parent/commit group/domain payload refs. | Membuat `UNIQUE(logical_fact_identity)` dan key encoding executable. |
| XL-AM-04 | Audit lineage hybrid exact: migration-copied `audit_events` tetap masuk `federation_lineage` agar companion one-to-one completeness terpenuhi; post-genesis runtime audit events tidak membuat runtime lineage rows karena `federation_audit_chain` adalah specialized lineage canonical; genesis audit tidak punya generic lineage. | Menjaga companion completeness tanpa menduplikasi runtime chain/lineage atau membuat genesis migration audit paradox. |
| XL-AM-05 | Operational audit event mempunyai ledger row terpisah `AUDIT_EVENT`; genesis chain row boleh menunjuk `FEDERATION_GENESIS` sequence 1. | Membuat audit/business provenance exact tanpa mengubah arti mutation kind. |
| XL-AM-06 | `commit_group_nonce` disimpan; `commit_group_digest` dan `mutation_instance_digest` punya exact domain-separated formulas. | Menghapus prose ambiguity dan membuat oracle recomputeable. |
| XL-AM-07 | Ledger/chain sequence dialokasikan dengan `MAX+1` di dalam `BEGIN IMMEDIATE` transaction yang sama. | Membuat dense committed order/no-gap reasoning executable di SQLite single-writer model. |
| XL-AM-08 | Control-plane migration journal memakai deterministic migration id, initial head, position digest, rows digest, dan batch digest yang mengecualikan wall-clock. | Membuat crash recovery/idempotency deterministic. |
| XL-AM-09 | Runtime write SQL harus statically discoverable; dynamic raw table interpolation yang tidak machine-checkable dilarang atau memerlukan exhaustive expansion proof. | Mencegah static coverage oracle menjadi teater. |
| XL-AM-10 | Oracle lineage reconciliation time-scoped: migration subset exact terhadap companion; post-activation runtime subset exact terhadap `EXACT_NEW`. | Mencegah oracle false-fail setelah runtime writes sah. |
| XL-AM-11 | Cost-derived digest tidak boleh di-emission kepada actor `cost_hidden`; internal verifier berwenang tetap recompute. | Menjaga permission boundary cost-hidden dari surrogate leak. |
| XL-AM-12 | Schema target/version tidak dipilih. Schema authority/owner implementation gate harus mengalokasikan contiguous lane-local version. | Menghindari collision dengan lane schema lain dan menjaga owner/sequencing boundary. |
| XL-AM-13 | Ledger DDL mengunci class/kind exact: sequence 1 hanya migration genesis; semua sequence runtime adalah `RUNTIME_POST_CUTOVER` non-genesis. | Menutup misclassification migration/runtime pada level database, bukan hanya oracle. |
| XL-AM-14 | Runtime mutation pada copied/mutable row memakai logical identity yang tersimpan di lineage; insert baru memakai exact identity; hard delete report-relevant dilarang/STOP amendment. | Menjaga origin/asal migration tetap exact sambil memungkinkan lifecycle post-cutover. |
| XL-AM-15 | Control batch rows digest, initial previous digest, dan advancement `next_batch_index`/journal head didefinisikan atomically. | Menutup ambiguity crash recovery/idempotent resume. |
| XL-AM-16 | Canonicalization dipisah tegas: upstream boundary/copy-forward byte verification memakai boundary canonical suite; exact/federation semantic digests dan exact artifact payload memakai report-federation canonical suite. Exact artifacts memakai detached `exact-federation-artifact-envelope.v1` dengan trust cryptography boundary. | Mencegah digest mismatch akibat NFC/byte-preserving canonicalization yang memang berbeda di cross-design authority. |
| XL-AM-17 | Derivation exact `audit_events`→chain semantic fields didefinisikan (§4.3.1): strict ISO-millisecond→microseconds conversion, int→decimal-string location, sentinel reserved `audit.entity.none` untuk `object_type` null, null-preserving entity key digest, `redaction_class` lookup registry versioned, `attachment_refs_json='[]'` v1. | Schema existing tidak memuat redaction/attachment fields dan `object_type` nullable sementara chain DDL NOT NULL; tanpa derivation exact contract tidak executable. |

## 4. Adversarial findings r1 dan disposition

Doubt-driven review dilakukan sebagai degraded self-adversarial review dalam lane non-interaktif ini; cross-model second opinion tidak dijalankan karena lane dispatch non-interaktif dan tidak ada authorization eksplisit untuk external CLI. Ini bukan substitute untuk independent implementation review nanti.

| Finding adversarial | Severity awal | Disposition r1 |
|---|---|---|
| Circular dependency bila exact genesis memakai final migration report hash | fatal design gap | **closed spec** oleh XL-AM-01 input digest |
| Copied rows dapat terlihat sebagai `EXACT_NEW`/runtime writes | fatal correctness gap | **closed spec** oleh install mode, partition check, sequence 1, no per-row ledger |
| Per-row ledger untuk seluruh copy-forward membuat exact epoch tidak bermakna dan membengkak | high | **closed spec** oleh XL-AM-02 |
| Logical identity aggregate/detail ambiguous sehingga unique constraint tidak implementable | high | **closed spec** oleh XL-AM-03 |
| Audit events memerlukan lineage tetapi genesis audit tidak dapat memenuhi runtime/migration checks; copied audit rows juga dapat hilang dari companion completeness | high | **closed spec** oleh XL-AM-04 hybrid audit lineage, audit highwater partition, dan XL-AM-05 |
| Ledger kind tunggal tidak dapat mewakili business fact dan audit event pada row sama | high | **closed spec** oleh audit ledger rows terpisah |
| Commit group digest hanya prose/random tidak recomputeable | high | **closed spec** oleh nonce + exact formula + unique `(commit_group_digest,intra_commit_order)` |
| Sequence dense/no-gap tidak punya allocation algorithm | high | **closed spec** oleh `MAX+1` dalam `BEGIN IMMEDIATE` |
| Control state `VALIDATED` mustahil disimpan sebelum control schema ada | medium | **closed spec** oleh pre-control journal/bootstrap semantics |
| Batch digest berubah karena wall-clock sehingga retry/crash comparison tidak deterministic | medium | **closed spec** dengan mengecualikan `committed_at` dari batch digest |
| Static coverage scanner dapat dilewati dynamic SQL | high | **closed spec boundary** oleh statically discoverable SQL requirement; implementation proof tetap pending |
| Oracle companion↔physical equality false-fail setelah runtime activation | high | **closed spec** oleh XL-AM-10 time-scoped reconciliation |
| Cost-bearing row digest menjadi surrogate leak bagi `cost_hidden` actor | high permission risk | **closed spec boundary** oleh XL-AM-11; consumer implementation proof pending |
| Migration-time lineage dipasang tanpa physical target proof | fatal integrity risk | **closed spec** oleh target membership pass dan exact fail-closed list |
| First runtime ordinal reuse/gap melalui manual allocator mutation | fatal inventory risk | **closed spec boundary** oleh monotonic trigger, transaction algorithm, first-write proof; runtime ownership XG-19 tetap open |
| Companion ordering belum tentu sama dengan install ordering | medium cross-artifact dependency | **open dependency** — design fail-closed pada wrong order; implementation harus memvalidasi upstream schema atau meminta amendment, tidak boleh silent sort |
| Write-path coverage membutuhkan refactor luas di banyak service | high implementation risk | **open implementation/owner scope gate** — contract menjadikan ini hard requirement, tidak boleh dilonggarkan diam-diam |
| Schema version collision dengan lane lain | medium | **open schema authority gate** — design sengaja tidak memilih angka |
| Same-host tamper-proof overclaim | high threat-model risk | **closed boundary** — design hanya tamper-evident; owner D1/custody tetap berlaku |
| Runtime update pada copied row dapat kehilangan migration origin bila identity dihitung ulang sebagai `EXACT_NEW` | high correctness risk | **closed spec** oleh XL-AM-14 stored-lineage identity semantics |
| Ledger class/kind dapat inconsistent walau sequence/install mode benar | medium | **closed spec** oleh XL-AM-13 DDL consistency check plus oracle |
| Batch row commit tetapi state `next_batch_index`/journal head advancement ambiguous | high recovery risk | **closed spec** oleh XL-AM-15 atomic control advancement |
| Boundary/copy-forward byte-preserving canonicalization dan federated NFC canonicalization tercampur sehingga digest upstream/consumer mismatch | fatal interoperability risk | **closed spec** oleh XL-AM-16 dual-domain separation; companion digest-algorithm declaration tetap open dependency |
| Production evidence/owner approval tercampur dengan fixture PASS | high governance risk | **closed boundary** — environment tags dan verdict dokumen melarang inference production GO |

Tidak ada finding fatal yang tersisa pada level semantic design yang dapat ditutup dokumen ini sendirian. Semua implementation proof, upstream artifact availability, owner decisions, schema allocation, rehearsal, dan production/cutover authorization tetap open gates.

## 5. Evaluasi terhadap cross-design authority

1. **Vocabulary.** Design memakai `E0`, `B0`, `P0={P0_T}`, `H={H_T}`, `S_final`, dan `N`; tidak memakai legacy bare `T0` untuk artifact baru.
2. **Artifact boundary.** Design tidak mengubah producer artifact copy-forward/boundary/federated. Ia mendefinisikan exact-side artifacts tambahan dan hard input consumption.
3. **Sequencing.** Migration seal dan runtime activation dipisah. Copy-forward/EM6/EM7/first-write proof tetap harus ada sebelum bridge production evidence/cutover/closure sesuai cross-design.
4. **Fail-closed production posture.** Dokumen tidak membuat production-shaped sealing valid tanpa owner gates, custody/trust evidence, schema/registry hashes, baseline artifacts, partition/lineage/ordinal reconciliation, dan production evidence.
5. **Fixture posture.** Synthetic fixtures hanya membuktikan contract/oracle/fixture implementation dan wajib environment-tagged.
6. **Owner boundary.** Design tidak memutuskan owner authorization, implementation freeze, schema version, XG-19 ownership, production thresholds, operational cutover, atau production GO.

## 6. Residual gates yang tetap terbuka

| Gate | Mengapa terbuka | Evidence/keputusan yang dibutuhkan |
|---|---|---|
| XG-22 implementation freeze | belum dibuka owner/Patrick | explicit unfreeze scope file/module/lane |
| XG-19 runtime ownership | allocator/global idempotency/key reuse ownership belum diputuskan | owner/runtime decision + implementation plan |
| schema target/version | design tidak boleh memilih angka karena lane lain juga additive | schema authority allocation + sequencing declaration |
| upstream production artifacts | logical lineage companion/partition/ordinal/key handoff production nyata belum ada pada lane ini | signed artifact set atau fixture-only dispatch declaration |
| companion ordering/canonical compatibility | upstream final artifact schema harus dibuktikan ordered serta menyatakan digest algorithm untuk `logicalFactIdentity`/`copyLineageDigest`; trust envelope exact-side juga harus cocok implementation boundary | schema confirmation/amendment; no silent sort/translate/re-envelope |
| write-path refactor scope | coverage menyentuh banyak service/write families | owner-approved scope/phasing dan TDD implementation lane |
| migration authorization concrete actor/window/custody | bukan keputusan agent | signed `exact-federation-migration-authorization.v1` dan witness/trust evidence |
| production/rehearsal numeric thresholds | batch/memory/wall-clock/freeze slack memerlukan measurement | WS-04 rehearsal evidence + owner acceptance |
| runtime activation | migration seal tidak sama dengan operational enablement | first-write proof + registry verification + owner/runtime gate |
| operational cutover/production GO | di luar lane | WS-04/WS-05/program/owner final gates |
| downstream bridge integration | exact artifacts harus divalidasi consumer | bridge compatibility proof atau amendment |
| cost/redaction consumer enforcement | design hanya boundary contract | consumer implementation tests untuk cost-hidden/actor permissions |

## 7. Lane prompt synchronization checklist

`lane-prompts/post-migration/24-exact-lineage-migration.md` telah disinkronkan untuk:

1. menyatakan prompt sebagai future dispatch, bukan izin implementation saat ini;
2. menunjuk design XG-22 sebagai implementation contract authoritative;
3. membaca cross-design reconciliation, federated R3, copy-forward R3, boundary design, sequencing plan, dan implementation facts current;
4. memakai temporal/partition vocabulary yang sama tanpa membuat authority kedua;
5. memisahkan migration seal dari runtime activation dan production/cutover approval;
6. menuntut canonical/hash foundation, write-path registry, logical DDL/triggers, input/authorization verifier, genesis installer, streaming companion recovery, ordinal first-write proof, runtime composer, audit chain integration, report/oracle;
7. menuntut fixture XL-F01..XL-F12, crash matrix XL-C01..XL-C13, negative matrix, scale/memory evidence, dan `npm run verify` PASS;
8. melarang owner decision oleh agent, production GO claims, parallel write agents, manual artifact editing, dependency baru tanpa persetujuan, dan silent upstream schema changes.

## 8. Verification lane ini

`npm run verify` pertama gagal karena dependency worktree belum terinstall: `tsc is not recognized`. Sesuai precedent lane, `npm ci --ignore-scripts` dijalankan; 27 packages terinstall, audit 28 packages, `found 0 vulnerabilities`, tanpa perubahan `package.json`/`package-lock.json`.

`npm run verify` kemudian dijalankan ulang dan **PASS** dengan exit code 0. Run fresh final dilakukan setelah seluruh consistency amendments terakhir (hybrid audit lineage, derivation §4.3.1, XL-AM-17) pada bentuk final dokumen, juga **PASS** exit code 0:

1. `npm run typecheck` (`tsc --noEmit`) PASS;
2. `npm run check:exact-money-static` PASS: `exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries)`;
3. `npm test` PASS: `pass 1941`, `fail 0`, `cancelled 0`, `skipped 0`, `todo 0`, duration `108915.106ms`.

Karena lane ini docs-only dan tidak mengubah `src/`/`scripts/`/`package*.json`, hasil verify identik secara scope terhadap baseline repository; ia adalah verification baseline repository/docs lane, bukan proof implementation XG-22.

## 9. Final disposition

Contract r1 menutup ambiguity semantic XG-22 yang dapat ditutup pada level design: lineage migration/runtime separation, logical DDL, canonical hash/wire, allocator, first-write proof, write coverage, audit chain, companion consumption, crash/idempotency, authorization boundary, negative tests, fixtures, dan oracle.

Verdict final tetap:

- **implementation gate:** CLOSED;
- **owner authorization:** NOT DECIDED di lane ini;
- **implementation-ready claim:** NOT MADE;
- **production migration GO:** NOT GIVEN;
- **operational cutover GO:** NOT GIVEN;
- **fixture implementation:** hanya dapat mulai setelah Patrick/owner membuka XG-22 dan dependency/scope preconditions prompt terpenuhi.
