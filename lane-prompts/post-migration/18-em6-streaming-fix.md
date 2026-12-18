# Lane 18 — EM6 streaming/chunked fix untuk migrasi exact-money production-scale

Kamu lane implementasi `post-migration-18-em6-streaming-fix` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-02 pre-migration blocker P0**. Tugasmu mengimplementasikan desain `docs/ops/em6-streaming-redesign-2026-12.md` versi amendemen r3: EM6 harus selesai deterministic pada fixture production-scale dengan memory bounded, canonical report digest byte-exact, evidence row-level chunked/resumable, archive replay authoritative, final migration transaction atomic tetapi minimized, dan recovery post-commit terdefinisi.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk WS-02, menyetujui sequencing terhadap WS-01, dan meratifikasi amendemen r3. Precondition sequencing exact: WS-01 streaming/count/hash/accessor contract sesuai R3-08 harus selesai/terratifikasi sebelum coding WS-02. Jika freeze masih aktif, WS-01 belum final, WS-01 masih hanya mengekspos `ReadonlyMap` production-scale, atau sequencing belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `git remote -v` dan pastikan mengarah `rinopatrick/kasir-sendiri`. Jika bukan, STOP dan laporkan mismatch.
3. Baca `AGENTS.md`. Invoke skill yang relevan sesuai lifecycle. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/em6-streaming-redesign-2026-12.md` — source of truth desain amendemen r3;
   - `docs/reviews/em6-streaming-design-adversarial-2026-12.md` — temuan A-01..A-18/F-01..F-06 yang harus diselesaikan, bukan hanya disebut;
   - `docs/reviews/em6-design-amendments-r2-2026-12.md` — changelog amendemen r2 dan coverage findings;
   - `docs/reviews/em6-design-amendments-r3-2026-12.md` — traceability penutupan R2-01..R2-15 dan residual owner gate exact;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing, dan gate register lintas desain;
   - `docs/reviews/em6-canonical-characterization-2026-12.md` — canonical byte/sparse/null authority;
   - `docs/ops/ws01-scale-cost-fix-design-2026-12.md` — owner-correction semantics dan dependency baseline;
   - `docs/reviews/migration-scaling-curve-2026-12.md` — bukti failure 100k/250k/500k;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-02 dan gate G2;
   - `docs/ops/cutoff-window-analysis-2026-12.md` — mengapa 14 hari tetap membutuhkan streaming EM6;
   - `docs/reviews/adversarial-round21-2026-12.md` khususnya batas hash/signature versus correctness semantik;
   - `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md` dan `docs/decisions/0026-exact-money-evidence-export-streaming.md` sebagai precedent streaming yang **berbeda payloadnya**;
   - `src/db/exact-money-em6-migration.ts`, `src/db/exact-money-conversion.ts`, `src/db/backup-lane-schema.ts`, `src/db/exact-money-em7-migration.ts`, `src/db/exact-money-precondition-artifacts.ts`, dan `src/db/schema.ts` pada HEAD aktual.
5. Branch lama `x/plan-pm-18-em6-streaming` boleh dibaca sebagai referensi historis, tetapi provenance-nya campuran. **Jangan merge atau copy utuh.** Desain yang berlaku adalah dokumen WS-02 amendemen r3.
6. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Commit incremental diperbolehkan sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Ubah EM6 dari pipeline monolitik menjadi pipeline streaming/chunked/resumable sesuai desain amendemen r3. Buktikan pada 100k, 250k, 500k, dan 1M sales bahwa migration complete tanpa `RangeError: Invalid string length` atau heap OOM. Jangan hanya menaikkan heap Node. Jangan mengubah conversion semantics, rejection policy, artifact single-use semantics, atau evidence-chain meaning untuk membuat test pass.

## Keputusan yang tidak boleh dilanggar

1. **Digest utama byte-exact.** Implementasi streaming harus menghasilkan digest yang sama dengan `em6-legacy-canonical-json-sha256-v1` untuk logical payload sama pada baseline implementation tepat sebelum refactor. Jika WS-01 sudah mengubah shape row report/counts, baseline pasca-WS-01 yang dipakai. Digest v2/algorithm versioning hanya boleh melalui owner approval eksplisit dan bukan bagian lane ini.
2. **Input inventory exact.** Implementasikan `em6-input-inventory/v1` memakai `em6-canonical-json-small/v1`, conversion-spec hash, semantic snapshot binding, fraud payment digest exact, owner-correction artifact content binding, runtime/SQLite/zlib environment policy, algorithm labels, dan inspectable sidecars sesuai R3-07. Input yang tidak tercatat tidak boleh memengaruhi conversion/evidence; unknown input/version fail closed.
3. **Sparse/null/presence exact.** Absent, present-null, dan present-value tidak boleh dikaburkan oleh SQL `NULL`. Workspace harus menyimpan presence tri-state atau canonical sparse bytes untuk optional fields. `owner_corrected` membawa provenance hashes hanya untuk outcome itu; outcome lain absent, bukan null.
4. **Duplikasi logical rows tetap di-hash.** Canonical v1 memuat row evidence di `columns[*].rows` dan lagi di top-level `rows`. Streaming boleh membaca ulang workspace/archive, tetapi tidak boleh menghilangkan duplikasi logical itu.
5. **Ordering deterministic.** Logical order adalah `ALL_COLUMNS` order lalu `ORDER BY rowIdColumn` per kolom. Physical scan boleh row-major per table asalkan logical iterator tetap column-major dan regression ordering membuktikan ekivalensi. Batch/chunk size bukan input digest. Typed keyset harus membedakan integer bigint dan text.
6. **Conditional cross evidence sama seperti legacy.** Jika conversion scan rejected, failure report tidak menyertakan cross validation. Jika conversion bersih tetapi sale/payment cross validation rejected, cross rows ditambahkan setelah conversion rows dalam detection order sale lalu payment.
7. **Heap bounded, disk linear.** Tidak ada `WorkRow[]` total, `column.report.rows` total, `outputs[]` total, `Map` seluruh conversion/fraud/owner-correction evidence, array cross evidence total, `flatMap` rows total, `.all()` tak terbatas di path EM6, atau canonical string seukuran report. Cross evidence dan owner corrections diperlakukan unbounded `O(N)` kecuali hard bound numerik owner explicit.
8. **Workspace sidecar migration-only.** Workspace SQLite bukan runtime overlay dan bukan authority. Data binding mismatch fail closed; jangan auto-delete workspace mismatch/corrupt. Workspace wajib exclusive lock, owner token, fencing epoch, journal/synchronous/checkpoint policy explicit, dan ATTACH/DETACH lifecycle di luar transaction sesuai desain.
9. **Data binding dan execution binding terpisah.** Resume memerlukan `em6_data_binding_hash` sama. Report checksum memakai initial scan-validation `preconditionEvidenceHash` yang frozen sesuai R3-01; renewal execution window/artifact mengubah current precondition/execution binding di manifest/metadata/result tetapi tidak mengubah checksum. Renewal setelah data change harus quarantine.
10. **Archive replay authoritative.** Setelah chunk ditulis, seluruh archive wajib dibaca ulang dari disk, didecompress, di-parse, divalidasi sequence/ranges/counts/schema/canonical byte equality, dan direplay menjadi report digest v1 memakai scalar/spec/staging equation R3-03 sebelum manifest final/final transaction. Workspace checksum hanya diagnostic.
11. **Logical chain dan artifact chain terpisah.** Simpan/verifikasi `logical_row_chain_digest`, `artifact_byte_chain_digest`, dan `whole_payload_uncompressed_sha256` sesuai formula desain. Report checksum tidak boleh bergantung pada compressed bytes.
12. **Final transaction atomic tetapi minimized.** Full semantic/fraud/content validation terakhir dilakukan pre-final sebelum `BEGIN IMMEDIATE`. Di dalam final transaction hanya consistency/state checks, artifact consumption, DDL, set/batched SQL mutation, staging insert, coverage/FK validation, report summary, dan metadata insert sesuai cost classification R3-05. Full scan tidak boleh berada dalam write transaction; linear mutation/insert/validation yang tersisa harus indexed dan diukur.
13. **Recovery state machine wajib.** Resume dimulai recovery reconcile sebelum artifact validation. Post-commit/pre-response crash harus masuk `final_committed`: tidak scan ulang, tidak consume ulang, tidak DDL ulang; kembalikan descriptor kecil dari committed evidence. Post-commit trust chain memakai immutable DB+archive, bukan live recompute/workspace; workspace absent setelah evidence complete tidak menggagalkan success. Mismatch/incomplete evidence quarantine.
14. **Runtime API kecil dan versioned.** Success/error result tidak memuat `rows`. Gunakan descriptor + streaming accessors sesuai desain. `error.report.rows` lama sengaja dihapus; seluruh consumer production CLI/tests/harness harus dimigrasikan eksplisit.
15. **Verifier streaming.** Jangan memperbaiki migration tetapi membiarkan `validateEm6SemanticEvidence` monolitik. Legacy layout tidak punya embedded full rows; verifier harus semantic-recalculate atau menolak dengan reason exact.
16. **Fail-closed metadata.** Unknown digest/archive algorithm, missing chunks, chain mismatch, sparse/presence mismatch, provenance binding mismatch, atau corrupt workspace harus ditolak. Path file bukan identity.
17. **Scope EM6-only.** Acceptance scale/memory lane ini hanya membuktikan blocker EM6. EM7/EM8/EM9/EM10 chain small-fixture harus tetap valid, tetapi production migration chain belum terbukti feasible sampai downstream diukur/diredesain.

## Kontrak amendemen r3 yang wajib diimplementasikan

Amendemen r3 bukan opsi implementasi. Ringkasan binding berikut menunjuk ke section 0.1 desain sebagai authority:

1. **R3-01 initial precondition semantics.** Report `preconditionEvidenceHash` dibekukan pada preflight scan-validation pertama. Renewal mengubah current precondition/execution binding di manifest/metadata/result, tetapi tidak mengubah report checksum. Final memeriksa initial dan current equality terpisah.
2. **R3-02 post-commit trust chain.** Setelah commit, trust anchor adalah immutable DB report+metadata plus sealed archive/sidecars; live recompute data binding dilarang dan workspace hanya diagnostic. Workspace absent setelah committed evidence complete tetap `final_committed`.
3. **R3-03 replay equation.** Replay harus mereconstruct scalar/spec/summary/row report persis dari manifest plus `input-inventory.json`, `conversion-spec.json`, dan `execution-contract.json`; tampering scalar/staging/spec harus gagal.
4. **R3-04 fencing.** Implementasikan persistent monotonic fence sidecar/token/events sesuai desain. Operational writer-stop tetap non-cryptographic boundary; equality checks bukan freshness proof.
5. **R3-05 final cost contract.** “Cheap” berarti tidak ada full scan/validation ulang dalam write transaction, bukan constant-time. Semua final lock/WAL/rollback/query metrics wajib diukur; production threshold owner-ratified.
6. **R3-06 query/index proof.** Index writeback/projection dan `EXPLAIN QUERY PLAN` regression wajib membuktikan tidak ada per-row full scan/temp B-tree join utama unbounded.
7. **R3-07 canonical inventory.** Gunakan `em6-canonical-json-small/v1`, algorithm/version labels exact, runtime/SQLite/zlib environment binding, unknown input fail-closed, dan sidecars inspectable.
8. **R3-08 WS-01 decision.** WS-01 streaming/count/hash/accessor contract adalah precondition. Jangan mengimplementasikan EM6 production-scale di atas `ReadonlyMap` total.
9. **R3-09 relocation.** Implementasikan/dukung `relocation-events.jsonl` versioned sidecar bila relocation dilakukan; event bukan trust anchor.
10. **R3-10 failure states.** Tambahkan failure sealed/preflight states; failure archive diagnostic immutable, retry setelah input/owner-correction change memakai workspace/data binding baru.
11. **R3-11 canonical bytes.** Setiap JSONL row harus byte-equal canonical re-emission; parse-equivalent noncanonical gagal.
12. **R3-12 zero rows.** Implementasikan zero rows/zero chunks exact: no chunks, chain0, empty ranges tanpa `firstSeq`/`lastSeq`, golden test.
13. **R3-13 runtime API exact.** Implementasikan interfaces/descriptors/errors/accessor serialization sesuai section 6.4 desain, bukan type-sketch.
14. **R3-14 EM7 boundary.** EM7 menjalankan structural committed-evidence gate sebelum dual-write; ia tidak wajib full row replay tetapi wajib fail closed pada archive/sidecar/chunk missing/corrupt.
15. **R3-15 baseline authority.** Pinned JSON artifact adalah scalar authority; tambahkan static consistency test.

## Order implementasi yang diwajibkan

Ikuti order ini agar setiap perubahan punya red-green loop yang jelas. Jangan menulis seluruh arsitektur dalam satu commit besar tanpa test intermediate.

### 1. Baseline characterization, input inventory, dan golden digest

- Aktifkan/gunakan golden checksum EM6 small-fixture dari implementation baseline sebelum refactor untuk success dan failure.
- Dokumentasikan apakah baseline memakai shape pre-WS-01 atau post-WS-01. Pinned JSON artifact adalah scalar authority sesuai R3-15; tambahkan static consistency test untuk success `25/901` dan failure `25/25`. Jika sequencing WS-01 streaming contract belum resolved, STOP dan eskalasi.
- Tambahkan failing tests dulu untuk `em6-input-inventory/v1`, conversion-spec hash, fraud payment input digest exact, sparse/null/presence vectors, dan owner-correction shape pasca-WS-01.
- Canonical characterization sparse array harus diputuskan sesuai desain: primitive parity boleh membuktikan byte behavior lama, tetapi schema-specific EM6 emitter fail-closed pada array hole karena shape report EM6 tidak boleh sparse.

### 2. Canonical streaming writer dan presence emitter

- Implementasikan writer byte-parity terhadap `stableReportJson`/`sha256Canonical` lama.
- Tulis unit/property tests terlebih dahulu untuk UTF-16 key ordering, Unicode/escaping, bigint decimal-string, finite numbers/negative zero, undefined omission, nested arrays/objects, explicit undefined array element, sparse array behavior, sparse cross-evidence objects.
- Implementasikan schema-specific emitters dengan presence tri-state. Jangan menebak absent vs null dari SQL NULL.
- Instrument test untuk membuktikan writer tidak membangun string seukuran payload total; fragment/update bounded oleh satu object/row kecil.
- `sha256Canonical` lama boleh tetap dipakai untuk object kecil bounded; path rows besar tidak boleh memakainya.

### 3. Workspace schema, locking, binding, dan ATTACH lifecycle

- Buat workspace SQLite sidecar dan schema session/checkpoint/evidence/owner-corrections/projection/cross/summaries/archive-state/binding-events sesuai desain.
- Implementasikan exclusive inter-process workspace lock, persistent monotonic fence sidecar/token/events sesuai R3-04, journal/synchronous/checkpoint policy, dan detection corrupt/binding mismatch fail-closed. Main database harus memakai durable process lock production (`openDurableKasirDatabase`/handle assertion); workspace lock memakai primitive equivalent yang child-process-tested. Dokumentasikan writer-stop evidence yang acceptable untuk crash gap; equality checks bukan freshness proof.
- Implementasikan data/execution binding split dan renewal events. Workspace key berasal dari data binding + workspace format version, bukan window/path.
- Implementasikan covering/logical/writeback/projection index dan typed keyset scan index sesuai R3-06; tambahkan `EXPLAIN QUERY PLAN` regression untuk final mutation dan staging insert.
- Tentukan lifecycle `ATTACH` read-only/verified sebelum `BEGIN IMMEDIATE`, detach setelah transaction berakhir; tulis tests failure attach tidak meninggalkan consumption marker.

### 4. Owner-correction streaming ingestion

- Refactor integrasi validator WS-01/EM6 agar artifact movement-cost tidak berubah menjadi `ReadonlyMap` total pada path streaming.
- Parser streaming memvalidasi satu correction pada satu waktu dan menulis batch ke `owner_corrections` workspace dengan checkpoint atomic.
- Implementasikan lookup per-key/indexed batch untuk scan. Correction unknown/duplicate/wrong-item/tampered/unused/already-exact gagal sesuai WS-01.
- Bila WS-01 final belum menyediakan streaming/count/hash/accessor production contract sesuai R3-08, lane belum boleh mulai. Jika ditemukan saat implementation karena precondition salah, STOP dan eskalasi; jangan klaim memory bounded.

### 5. Scan conversion resumable dan column summaries

- Implementasikan scan conversion keyset row-major per table dengan batch transaction atomic: evidence rows + checkpoint dalam commit yang sama.
- Scan conversion harus narrow (row id + legacy/existing exact conversion fields); jangan membaca/men-hash full source row atau mengisi `group_projection` sebelum conversion scan terbukti bersih.
- Simpan structured typed evidence fields plus presence metadata; jangan menyimpan canonical JSON high-volume rows sebagai duplikasi uncompressed di workspace.
- Hitung counters, `sourceHash`, `exactOutputHash`, owner-corrected count pasca-WS-01, dan row counts streaming dari workspace.
- Implementasikan failure report digest conversion-only sesuai conditional behavior legacy.
- Test integer/text row ordering, kill mid-batch, resume after committed batch, duplicate/gap absence, null/duplicate row-id rejection, dan binding mismatch fail-closed.

### 6. Staging projection, post-DDL row shape, dan cross validation streaming

- Hanya setelah conversion scan bersih, scan full business rows streaming/keyset untuk membangun wide `group_projection`; jangan menyalin seluruh staging rows ke workspace.
- Implementasikan exact post-DDL source row-shape contract. Untuk `cash_sessions`, sintesis `opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor` sebagai present-null sebelum `rowEvidenceHash` bila projection berjalan pre-DDL. Golden test legacy-vs-streaming wajib mencakup open/closed/null variants.
- Hitung `conversion_status`, `source_row_hash`, dan `exact_row_hash` dengan logic staging lama.
- Evaluasi sale exact split dan payment fraud conflicts dari projection/lookup streaming dalam detection order sale lalu payment.
- Payment fraud evidence tidak boleh dimaterialkan menjadi `Map`; gunakan join/indexed lookup/order streaming.
- Simpan sparse cross evidence canonical exact dalam detection order dengan row type enum dan checkpoint batch atomic.
- Test cross-only failure, sale-before-payment ordering, conflict/non-conflict, conversion-rejection-no-cross behavior, adversarial 100% cross rejection, dan golden checksum.

### 7. Archive chunk writer, replay gate, dan manifest chain

- Implementasikan write order exact desain: input-inventory/conversion-spec sidecars setelah preflight seal, execution-contract setelah projection/cross prefinal, JSONL gzip chunks dengan temp-write/fsync/atomic rename/checkpoint, lalu manifest terakhir.
- Implementasikan logical/artifact chains dan `whole_payload_uncompressed_sha256` persis seperti formula desain, termasuk zero rows/zero chunks contract R3-12; compressed dan uncompressed identity dipisah.
- Implementasikan streaming reader/verifier: sequence continuity, counts, per-column ranges, cross type ranges, row schema, canonical byte re-emission equality, chunk hashes, chains, manifest hash, sidecar hashes, installation/content binding.
- Sebelum manifest final/final transaction, replay seluruh archive dari disk dan recompute report digest v1 dengan duplikasi logical rows plus scalar/spec/staging equation exact R3-03 memakai `input-inventory.json`, `conversion-spec.json`, dan `execution-contract.json`. Workspace checksum hanya diagnostic; mismatch/tampering fail closed.
- Implementasikan controlled renewal re-seal manifest untuk execution binding events sesuai desain. Chunks tidak berubah; manifest pre-final boleh direvisi hanya lewat protocol itu.
- Tulis negative tests untuk missing/corrupt/reordered/truncated chunks, extra/missing lines, valid-gzip-wrong-order rows, manifest mismatch, wrong binding, unknown algorithm, dan crash rename/checkpoint reconciliation.
- Gzip settings harus deterministic sedapatnya (`mtime=0`, no original filename, fixed level), tetapi compressed reproducibility bukan logical identity.

### 8. Pre-final validation dan final minimized atomic transaction

- Refactor precondition validation agar preflight/pre-final dapat non-consuming dan full semantic/fraud/content validation terjadi di luar write transaction.
- Implementasikan small validation token session/fencing-scoped yang memuat initial/current precondition hash, data binding, current execution binding, validation timestamp, dan fence epoch. Resume harus mengulang pre-final validation.
- Di dalam final transaction hanya consistency/state checks, artifact consumption, DDL, mutable conversion, staging insertion, coverage/FK validation, report summary, column summary, dan metadata evidence.
- Verify `em6_data_binding_hash`, input inventory hash, report initial `preconditionEvidenceHash` dan current precondition evidence hash, workspace state `archive_sealed_pre_final`, manifest hash, current execution binding hash, dan absence consumption marker sebelum consume.
- Gunakan `INSERT ... SELECT`/batched SQL dari source join workspace sesuai query/index contract; JS tidak materializes rows. Buktikan artifact consumption rollback ikut rollback dan rencana query tidak menyimpang.
- Ukur final write-lock duration, in-transaction consistency-check time, WAL bytes, checkpoint time, `INSERT ... SELECT` per table, rollback time forced failure, dan commit-to-response gap.

### 9. Recovery reconcile dan runtime API kecil

- Implementasikan recovery state machine `initialized → scanning → conversion_evaluated → staging_projection → archive_writing → archive_sealed_pre_final → final_committed` plus failure states `conversion_failed_evidence_sealed`, `cross_failed_evidence_sealed`, `preflight_failed`, dan terminal `quarantined` sesuai R3-10.
- Resume selalu reconcile `user_version`, immutable report, metadata, manifest/chain, consumption marker, workspace state/fencing, dan filesystem archive sebelum artifact validation.
- Implementasikan post-commit/pre-response mode `final_committed`: tidak scan ulang, tidak consume ulang, tidak DDL ulang; baca committed report/metadata/archive trust chain dan kembalikan small descriptor. Uji workspace intentionally absent tetapi immutable DB+archive complete tetap success.
- Implementasikan `ExactMoneyEm6RunResult`/failure error/versioned descriptor + streaming accessors sesuai desain. Migrasikan production CLI, operator entrypoint, scale harness, canonical harness, chain helpers/tests dari `.rows`.
- Quarantine memakai error terpisah berisi reason dan recovery descriptor kecil; tidak ada silent discard/repair.

### 10. Database metadata dan chain integration

- Tambahkan immutable metadata table untuk evidence streaming sesuai desain, dengan trigger immutable.
- Metadata wajib menyimpan `manifest_hash`, `logical_row_chain_digest`, `artifact_byte_chain_digest`, `whole_payload_uncompressed_sha256`, data/initial/current execution binding hashes, initial/current precondition hashes, input inventory/conversion-spec hashes, counts, bytes, algorithm labels, dan logical locator diagnostic.
- EM7 tetap hash-lock `report_hash`; sebelum dual-write tambahkan structural committed-evidence gate sesuai R3-14 untuk metadata/manifest/sidecars/chunk hashes/chains. EM7 tidak wajib full row replay, tetapi archive missing/corrupt pada streaming layout fail closed. Jangan mengubah EM7 source hash semantics untuk menyesuaikan bug shape streaming.
- EM10/report-archive integration menyimpan descriptor/hash/count/bytes external evidence, bukan embedded rows.
- Update production/operator CLI output agar mengembalikan descriptor archive/workspace/counts yang operator-relevant tanpa membocorkan path/secret yang tidak perlu.

### 11. Verifier streaming backward-compatible

- Refactor `validateEm6SemanticEvidence` menjadi streaming.
- Dukung committed evidence verification dari archive authoritative, semantic recalculation verification, dan legacy layout compatibility sesuai desain.
- Legacy absence discriminator harus eksplisit. Legacy full rows tidak embedded; verifier semantic-recalculate dari live state yang valid atau menolak dengan reason exact.
- Unknown/corrupt streaming metadata bukan silent fallback.
- Test database/report legacy small-fixture tetap terverifikasi atau ditolak dengan reason yang benar sesuai state.

### 12. Static guard, adversarial memory, dan scale harness

- Tambahkan static guard bila perlu untuk mencegah monolithic patterns kembali: `.all()` scan/staging/fraud/owner-correction tak terbatas, `flatMap` rows EM6, `sha256Canonical` report object with rows, map seluruh evidence.
- Update/extend harness `ops/migration-scaling-curve-2026-12/` untuk mengukur implementation baru. Jangan overwrite evidence failure lama; simpan evidence baru dengan nama jelas.
- Ukur memory per phase, throughput, disk workspace/archive/WAL, max canonical row bytes, completion status 100k/250k/500k/1M, SQLite cache/temp posture, dan metrics final transaction.
- Jalankan adversarial fixtures: cross-rejection rate 100% untuk sale/payment serta owner-correction artifact saturation/oversize sesuai desain.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete:

1. Unit parity streaming canonical writer vs `sha256Canonical` baseline, termasuk sparse/null/presence vectors.
2. Golden digest parity success/failure pada fixture kecil dengan baseline yang benar pasca-WS-01.
3. Input inventory/conversion-spec/fraud digest golden vectors exact.
4. Ordering tests integer IDs `1,2,10`, text refs numeric-looking, Unicode/case, null/duplicate rejection, dan row-major-to-column-major equivalence.
5. Presence tests `owner_corrected` provenance present/absent, explicit-null core field, sparse cross rows.
6. Cash `source_row_hash` legacy post-DDL vs streaming pre-DDL untuk open/closed/null variants.
7. Conversion rejection failure tidak menyertakan cross evidence; cross-only failure menyertakan cross rows sale lalu payment.
8. Archive roundtrip dan seluruh corruption/negative tests, termasuk valid-gzip-wrong-order rows, scalar/spec/staging tampering, missing sidecars, dan valid-parse-noncanonical JSONL bytes gagal sebelum final commit.
9. Logical chain, artifact chain, whole-payload hash diverifikasi terpisah.
10. Workspace binding mismatch fail-closed, tidak auto-delete.
11. Workspace concurrency: dua invocation dengan binding sama tidak dapat menulis bersamaan; fencing/lock loss quarantine.
12. ATTACH lifecycle failure tidak meninggalkan artifact consumption marker.
13. Kill/resume matrix: mid-scan pre/post batch commit, mid-cross validation, mid-archive chunk, chunk rename/checkpoint crash, manifest rename/state crash, pre-final, during final transaction, after successful commit before client response/operator output, repeated resume deterministic.
14. Window expiry diikuti valid renewal dengan unchanged data binding resume; report checksum tetap karena initial precondition frozen, manifest/metadata current binding berubah, renewal attempt after data change quarantine.
15. Artifact single-use consumption rollback bersama migration rollback.
16. Runtime API result/error kecil tidak memuat rows; accessor streaming bekerja; consumer migration tercakup compile/tests.
17. EM6→EM7→EM8→EM9→EM10 chain existing tetap pass pada small fixture.
18. Streaming verifier pass untuk chunked evidence dan legacy compatibility behavior yang disepakati.
19. Memory bounded proof: 500k dan 1M pass dengan `--max-old-space-size=512`, peak heap/rss dalam numeric ceiling, dan ratio growth sesuai desain.
20. Adversarial memory fixtures cross-rejection 100% dan owner-correction saturation pass/fail sesuai contract tanpa heap linear.
21. Final transaction measurement lengkap: lock duration, pre-final validation time outside transaction, in-transaction consistency-check time, WAL bytes, checkpoint time, insert-select per table, rollback time, commit-to-response gap, window slack, plus query-plan evidence. Production numeric threshold tetap owner-ratified; jangan klaim operasional feasible hanya dari pass test.
22. Scale regression: 100k/250k/500k/1M complete tanpa `RangeError`/OOM. Tambahkan zero rows/zero chunks golden dan post-commit workspace-absent recovery test. Jika 1M tidak feasible di environment lane, STOP dan eskalasi; jangan menurunkan acceptance gate diam-diam.
23. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- digest v1 byte-exact parity terbukti pada baseline post-WS-01 yang benar;
- input inventory, sparse/null/presence, post-DDL row-shape, dan fraud digest contracts terimplementasi exact;
- tidak ada monolithic report/string/array/map pada path migration/verifier;
- memory bounded terbukti pada 500k/1M termasuk adversarial cross/owner-correction fixtures;
- archive replay membuktikan rows plus scalar/spec/staging equation merekonstruksi report checksum sebelum seal/final; canonical byte proof dan zero-row edge cases pass;
- logical row chain dan artifact byte chain diverifikasi terpisah;
- resume tidak mengulang seluruh scan dari nol, tidak menghasilkan duplicate/gap, renewal protocol bekerja dengan initial-precondition checksum semantics, dan post-commit crash kembali `final_committed` melalui immutable DB+archive trust chain;
- workspace locking/fencing dan ATTACH lifecycle aman;
- final transaction artifact consumption atomic, full validation berada di luar write transaction, linear mutation/insert/validation indexed, dan measurement/threshold residual dilaporkan exact;
- runtime API descriptor+accessor streaming versioned dan consumer production/tests sudah migrasi;
- EM7/EM8/EM9/EM10 chain small-fixture tetap valid;
- evidence measurement baru tersimpan di `ops/` dengan boundary synthetic/disposable jelas;
- `npm run verify` hijau;
- ringkasan final menyebut eksplisit apa yang diukur, final lock/WAL metrics, apa yang belum membuktikan production GO, dan bahwa acceptance ini **EM6-only** karena EM7+ masih perlu measurement/redesign downstream.

## Out of scope

- Owner-approved digest v2 atau perubahan evidence-chain algorithm.
- Archive-cutoff copy-forward implementation, federated reporting bridge, baseline derivation, atau boundary manifest archive-cutoff.
- Evidence cadence/window redesign di luar renewal protocol EM6 yang tertulis di desain.
- Runtime overlay migration state di production schema.
- Menghapus/meringkas row evidence untuk memperkecil digest v1.
- Menjadikan 14 hari cutoff sebagai bukti safety tanpa rehearsal; cutoff adalah risk reduction, bukan correctness proof.
- Redesign EM7/EM8/EM9/EM10 production-scale. Lane ini hanya menjaga compatibility small-fixture dan metadata fail-closed.
- Klaim production migration GO. Gate G5/G6/G7 program R2 tetap berlaku.

## Risiko khusus

- **HIGH:** digest parity salah karena object key order/sparse rows/duplicate logical rows/presence null-vs-absent. Mitigasi: golden vectors dan differential property tests.
- **HIGH:** owner-correction/cross evidence diam-diam kembali ke heap map/array. Mitigasi: static guard, adversarial memory fixtures, workspace ingestion.
- **HIGH:** archive tampak valid tetapi rows tidak merepresentasikan report. Mitigasi: archive replay authoritative sebelum seal/final.
- **HIGH:** renewal window menghapus resume atau membuat manifest stale. Mitigasi: data/execution binding split, initial/current precondition semantics R3-01, dan controlled manifest re-seal.
- **HIGH:** post-commit crash salah dilaporkan sebagai failure/no-op. Mitigasi: recovery state machine dan fault injection after commit before response.
- **HIGH:** final transaction tetap besar dan WAL/disk dapat meledak. Mitigasi: disk preflight, measurement final lock/WAL, final set-based SQL, dokumentasi rollback behavior.
- **HIGH:** archive payload besar hilang/tidak ikut backup sehingga row-level evidence tidak dapat diverifikasi. Mitigasi: metadata hash-lock, packaging verification, operator evidence checklist.
- **HIGH:** resume salah setelah source berubah. Mitigasi: input inventory/data binding, semantic snapshot validation, fraud input digest, fail-closed workspace mismatch.
- **MEDIUM:** gzip compressed bytes tidak reproducible lintas platform. Mitigasi: uncompressed canonical bytes sebagai logical identity, compressed hash hanya artifact integrity.
- **MEDIUM:** workspace concurrency/ATTACH lifecycle menyebabkan split writer atau consumption tanpa transaction. Mitigasi: lock/fencing, attach before begin, detach after end, fault tests.
- **MEDIUM:** runtime API break tidak terdeteksi sampai akhir. Mitigasi: contract versioned dan consumer inventory di order implementasi.

## Output wajib commit

1. implementation streaming/chunked/resumable dan verifier streaming;
2. tests lengkap di atas;
3. evidence scale/memory/resume/final-lock baru di `ops/` dengan nama tidak menimpa evidence lama;
4. dokumentasi/runbook amendment yang diperlukan agar operator tahu archive chunks plus inventory/spec/execution-contract/relocation sidecars wajib ikut evidence package, writer-stop evidence untuk crash gap, dan renewal/recovery procedure;
5. ringkasan `npm run verify` hijau, scale yang benar-benar dijalankan, memory/disk/final-lock metrics, dan deviation yang masih ada;
6. explicit note bahwa ini bukan owner GO production migration dan acceptance hanya EM6-only sampai EM7+ production-scale dibuktikan.

Lane prompt ini siap dispatch setelah precondition owner gate di awal terpenuhi.
