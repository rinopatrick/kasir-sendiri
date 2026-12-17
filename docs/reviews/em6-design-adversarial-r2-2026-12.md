# Adversarial design review r2 — EM6 streaming redesign

Tanggal: 2026-12
Lane: `audit-em6-design-adversarial-r2`
Base/anchor yang direview: `a1dec529f5d4dd8de29a92771fbfc80565710b2e` (`a1dec52`)
Repo terverifikasi: `origin https://github.com/rinopatrick/kasir-sendiri.git`; worktree `x-audit-em6-design-adve-5c18757e18605c29`; HEAD persis anchor.
Jenis review: adversarial re-review independent terhadap desain amendemen r2. Ini adalah verdict **implementation-readiness desain**, bukan production GO.
Freeze compliance: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; satu-satunya file yang ditulis adalah review ini.

Notasi evidence:

- `D:<line>` = `docs/ops/em6-streaming-redesign-2026-12.md` pada HEAD.
- `L:<line>` = `lane-prompts/post-migration/18-em6-streaming-fix.md` pada HEAD.
- `R1:<line>` = `docs/reviews/em6-streaming-design-adversarial-2026-12.md`.
- `A2:<line>` = `docs/reviews/em6-design-amendments-r2-2026-12.md`.
- `C:<line>` = `docs/reviews/em6-canonical-characterization-2026-12.md`.
- `B:<line>` = `ops/em6-canonical-characterization/em6-small-fixture-digest-baseline.json` pada HEAD.
- `W:<line>` = `docs/ops/ws01-scale-cost-fix-design-2026-12.md`.
- `P:<line>` = `src/db/exact-money-precondition-artifacts.ts` pada HEAD.
- `M:<line>` = `src/db/exact-money-em6-migration.ts` pada HEAD.
- `X:<line>` = `src/db/durability.ts` pada HEAD.

## 0. Verdict utama

**NO-GO untuk implementation-readiness desain r2.**

Amendemen r2 adalah perbaikan besar dan nyata. Sebagian besar temuan lama sekarang mempunyai kontrak tertulis: streaming owner corrections/cross evidence, presence tri-state, logical-vs-artifact chain, archive replay gate, state machine recovery, measurement memory/RSS/final transaction, dan label EM6-only. Arah arsitektur tetap layak dipertahankan.

Namun desain masih belum cukup exact untuk diimplementasikan sebagai satu kontrak tunggal. Ada tiga critical specification gaps: semantics initial-versus-current `preconditionEvidenceHash` pada renewal, post-commit trust chain/data-binding equality, dan exact archive-replay digest equation. Ini bukan detail kosmetik: dua implementer yang sama-sama beritikad baik dapat menghasilkan evidence/recovery behavior berbeda sambil sama-sama mengklaim mengikuti desain. Review ini tidak membuktikan ada invariant yang logically impossible, tetapi membuktikan ada pilihan correctness yang belum dipilih dan ditulis exact.

Ringkasan matriks 30 item:

| Status | Jumlah | Item |
|---|---:|---|
| `resolved` | 15 | F-01, F-06; A-08, A-09, A-11, A-12, A-13, A-15, A-16; N-01, N-02, N-04, N-05, N-06, N-08 |
| `partial` | 15 | F-02, F-03, F-04, F-05; A-07, A-10, A-14, A-17, A-18; N-03, N-07, N-09, N-10, N-11, N-12 |
| `unresolved` | 0 | — |

`partial` di sini bukan berarti amendemen tidak membantu; artinya kontrak r2 sudah mengarah benar tetapi masih memiliki gap implementasi/correctness yang harus diamendemen sebelum freeze implementation dibuka. Tidak ada item yang saya klasifikasi `unresolved` dalam arti logically impossible; blocker utama adalah semantic ambiguity/under-specification pada correctness-critical path.

## 1. Input yang direview

Dokumen wajib sudah dibaca terhadap HEAD:

1. desain r2 `docs/ops/em6-streaming-redesign-2026-12.md`;
2. lane prompt implementasi `lane-prompts/post-migration/18-em6-streaming-fix.md`;
3. review adversarial r1 `docs/reviews/em6-streaming-design-adversarial-2026-12.md`;
4. changelog amendemen r2 `docs/reviews/em6-design-amendments-r2-2026-12.md`;
5. canonical characterization `docs/reviews/em6-canonical-characterization-2026-12.md`;
6. desain WS-01 `docs/ops/ws01-scale-cost-fix-design-2026-12.md`;
7. implementasi HEAD yang relevan untuk precondition hash, report shape, final validation, semantic snapshot, dan process lock.

Review ini tidak menguji implementation karena implementation memang belum ada; ia menilai apakah dokumen cukup exact untuk menjadi kontrak implementasi.

## 2. Verdict matrix F-01..F-06

| Item | Verdict | Evidence exact dan alasan |
|---|---|---|
| F-01 memory proof invalid | `resolved` | R2 sekarang menyatakan cross evidence, fraud evidence, owner corrections, dan provenance unbounded `O(N)` serta melarang array/map total (`D:177`, `D:372`); owner-correction ingestion streaming ke workspace (`D:258`); formula memory memakai `Xbatch` batch aktif, SQLite/native budget, RSS/external/arrayBuffers, scaling ratio, dan adversarial fixtures (`D:595-647`). Ini menyelesaikan hole r1 yang spesifik. Residual SQLite query-shape/indexing adalah hole baru R2-06, bukan pembalikan resolution F-01. |
| F-02 post-commit crash tidak recoverable | `partial` | State machine dan decision table sekarang ada: reconcile dimulai sebelum artifact validation (`D:421-426`), cabang `final_committed` melarang scan/consume/DDL ulang dan mengembalikan descriptor kecil (`D:432`), serta fault injection post-commit/pre-response wajib (`D:752-755`). Tetapi cabang itu mensyaratkan “data binding sama” (`D:432`) tanpa mendefinisikan apakah itu recompute live atau equality terhadap stored hash. Setelah DDL/mutation, data binding pre-migration tidak dapat direcompute dari live state yang sama. Recovery juga membaca workspace binding/state/fencing (`D:424`) dan workspace absent/corrupt fail-closed (`D:437`), padahal workspace dinyatakan scratch/bukan authority (`D:378`). Lihat R2-02. |
| F-03 archive chain tidak mengikat rows ke report checksum | `partial` | Archive replay gate sekarang wajib membaca/decompress/parse/validate chunks dan merecompute report digest dengan duplikasi logical rows sebelum manifest/final (`D:380-386`); negative valid-gzip-wrong-order wajib (`D:740`). Manifest small memang menyimpan beberapa scalar/hash (`D:553-563`), tetapi report digest juga mencakup conversion-spec fields, schema versions, `status`, `foreignKeyCheckPassed`, `stagingCounts`, dan column summaries (`D:203-207`) yang tidak punya exact derivation equation. Workspace hanya diagnostic (`D:384`). Replay gate belum membuktikan apa yang diklaimnya. Lihat R2-03. |
| F-04 execution-window binding menghilangkan resume | `partial` | Data/execution binding memang dipisah (`D:227-243`) dan renewal/re-seal ditulis (`D:389-399`); ini substantif menyelesaikan failure mode lama. Tetapi renewal mengganti artifact/window/precondition evidence (`D:234-239`, `D:395`) sementara report root input memuat `preconditionEvidenceHash` (`D:205`; behavior aktual juga di `M:467-480`) dan desain mengklaim renewal tidak mengubah report checksum (`D:399`). Hash precondition aktual mencakup execution window, backup/drill timestamps, dan artifact hashes (`P:272-277`). Desain tidak menyatakan apakah report field adalah initial scan-validation hash atau current/final artifact hash. Model initial-hash dapat membuat invariance checksum sah, tetapi belum diratifikasi/ditulis exact. Lihat R2-01. |
| F-05 input/presence contract tidak implementable | `partial` | Presence tri-state dan shape owner-corrected sekarang exact (`D:80-96`); input inventory, conversion-spec hash, fraud digest domain/order/encoding ditulis (`D:98-124`); lane mewajibkan golden/input tests (`L:54-66`, `L:157-162`). Tetapi inventory masih “minimal” (`D:100`) dan `SHA-256 canonical` untuk inventory/conversion-spec/data-binding tidak dinamai/didomainkan secara exact (`D:112-124`); runtime SQLite/Node/collation/gzip implementation yang memengaruhi ordering/encoding tidak masuk inventory; tidak ada enforcement proof untuk klaim input tak tercatat tidak boleh memengaruhi hasil (`D:18`). WS-01 interface juga belum direkonsiliasi. Lihat R2-07/R2-08. |
| F-06 cash post-DDL row-shape drift | `resolved` | Desain mendefinisikan `source_row_hash` sebagai legacy post-DDL row shape (`D:348`), menyebut exact key sets EM7 (`D:350-357`), dan mewajibkan empat cash exact keys disintesis present-null sebelum hashing (`D:359-368`). Ini persis menutup failure mode r1. |

## 3. Verdict matrix A-07..A-18

| Item | Verdict | Evidence exact dan alasan |
|---|---|---|
| A-07 pre-final/final split | `partial` | Full validation dipindah pre-final (`D:401`) dan final transaction dibatasi cheap equality/state checks plus writes (`D:403-415`). Tetapi freshness setelah pre-final bergantung pada writer-stop continuity yang belum bermekanisme exact, dan final transaction masih menjalankan staging coverage/FK validation yang linear/mahal (`D:411`; baseline menunjukkan coverage count dan `PRAGMA foreign_key_check` di `M:461-466`). Lihat R2-04/R2-05. |
| A-08 verifier backward compatibility | `resolved` | Klaim legacy embedded rows sudah dikoreksi: legacy layout dikenali explicit, verifier semantic-recalculate bila state valid atau menolak karena row-level evidence legacy tidak portable; corrupt/unknown streaming metadata bukan silent fallback (`D:659-665`). |
| A-09 logical vs artifact chain | `resolved` | `logical_row_chain_digest` uncompressed dan `artifact_byte_chain_digest` compressed dipisah dengan formula domain-separated/raw32/u64be (`D:506-540`); whole-payload hash juga terpisah (`D:542-551`); verifier dapat membedakan logical-valid-vs-packaging-corrupt (`D:565`). |
| A-10 path/artifact-root portability | `partial` | Content-hash portability dan normalization NFC/forward-slash/no traversal/no symlink/case-collision ditulis (`D:478-489`). Tetapi relocation audit trail tidak punya durable post-commit home: command dikatakan menulis relocation event di workspace/evidence metadata diagnostic (`D:489`), sementara immutable metadata table tidak punya relocation event fields dan dilindungi immutable trigger (`D:567-583`). Workspace retention/cleanup tidak didefinisikan. Lihat R2-09. |
| A-11 canonical byte micro-contract | `resolved` | UTF-16 ordering, undefined omission, bigint decimal string, finite number/JSON stringify, sparse cross objects (`D:64-76`), tri-state absent/null/value, array hole/undefined behavior, scalar success/failure, root-only manifestHash omission, dan golden vectors (`D:80-96`) sekarang konsisten dengan characterization (`C:62-181`, khususnya array hole `C:149-163`). Residual canonicalization inventory/manifest kecil dicatat sebagai R2-07, bukan unresolved N-04 lama. |
| A-12 ordering/index/keyset contract | `resolved` | Logical order, typed key, covering/logical index, keyset non-offset, collation equality, null/duplicate/unsupported rejection, dan regression integer/text/Unicode/case sekarang eksplisit (`D:126-166`). |
| A-13 archive manifest/state reconciliation | `resolved` | Heterogeneous row typing by schema/sequence, frozen chunk constants, lima crash rename/checkpoint/sealed-file cases, verify-then-adopt/quarantine, dan no silent overwrite sekarang eksplisit (`D:491-504`); fault tests sesuai (`D:753`). |
| A-14 workspace/process concurrency + ATTACH | `partial` | Exclusive lock, owner token, fencing epoch, WAL/FULL/cache/temp/mmap posture, attach-before-begin, detach finally, dan attach failure semantics sudah ditulis (`D:310-315`). Tetapi fencing epoch/owner-token generation, persistent storage, dan transfer across crash/resume tidak dispesifikasikan; primitive lock existing hanya sidecar transaction/holder random (`X:106-160`) dan belum membuktikan negative continuity selama gap. Lihat R2-04. |
| A-15 final transaction/WAL/lock measurement | `resolved` | Metrics wajib mencakup heap/RSS per phase (`D:640-647`) serta final write-lock, pre-final validation outside transaction, cheap validation, WAL bytes, checkpoint, insert-select per table, rollback, commit-to-response gap, dan window slack (`D:762-763`; lane `L:177`). Measurement contract ada walau hasil feasibility belum diketahui. |
| A-16 EM6-only scope warning | `resolved` | Scope EM6-only tertulis di keputusan desain (`D:22`), acceptance (`D:820-823`), lane acceptance (`L:198`), dan out-of-scope downstream (`L:208-209`). Tidak ada lagi pembacaan bahwa WS-02 sendiri memberi production chain GO. |
| A-17 writer-stop continuity runtime control | `partial` | R2 menambahkan process lock, re-acquire, writer inventory re-check, fencing/ownership verification, dan quarantine bila continuity hilang (`D:217`, `D:236`, `D:245`). Tetapi “tidak ada writer aktif/berwenang lain selama gap crash/resume” (`D:236`) adalah bukti negatif yang tidak mungkin diperoleh hanya dari inventory current/point-in-time; artifact validator existing memang memeriksa quiet inventory dalam window, tetapi itu bukan continuous fence (`P:211-220`). Mekanisme fencing exact tidak ada. |
| A-18 runtime API compatibility | `partial` | Small result/versioning/no-rows/accessor streaming/quarantine error terpisah sudah ditulis (`D:676-717`; lane `L:45`, `L:122-128`). Tetapi tipe `ExactMoneyEm6ColumnSummary`, archive descriptor, workspace descriptor, failure subset, dan quarantine error tidak diberi schema exact; consumer inventory masih kategori umum (`D:678`) bukan daftar file/caller exhaustive. Lihat R2-13. |

## 4. Verdict matrix N-01..N-12

| Item | Verdict | Evidence exact dan alasan |
|---|---|---|
| N-01 legacy embedded evidence salah | `resolved` | Legacy sekarang dinyatakan tidak memiliki full embedded row evidence; verifier semantic-recalculate atau menolak dengan reason exact (`D:663-665`). |
| N-02 logical/compressed chain tercampur | `resolved` | Chain uncompressed/compressed/whole payload terpisah (`D:506-551`). |
| N-03 path locator portability | `partial` | Contract path sudah ada (`D:480-489`) tetapi relocation audit/post-commit home belum terselesaikan (R2-09). |
| N-04 canonical micro-contract incomplete | `resolved` | Micro-contract report dan sparse/null/array-hole/scalar/manifest root omission sudah dilengkapi (`D:64-96`) sesuai characterization (`C:128-181`). |
| N-05 ordering/index/collation/typed-key missing | `resolved` | Contract typed key/keyset/index/collation/regression lengkap (`D:157-166`). |
| N-06 filesystem-vs-SQLite crash reconciliation incomplete | `resolved` | Kasus crash chunk/manifest/state/sealed-files didefinisikan verify-then-adopt/quarantine (`D:497-504`) dan state machine recovery/fault tests ada (`D:417-439`, `D:745-756`). |
| N-07 full validation dalam final transaction | `partial` | Full semantic/fraud/content validation dipindah pre-final (`D:401-415`), tetapi freshness fence tidak exact dan coverage/FK linear tetap dalam write transaction (R2-04/R2-05). |
| N-08 EM7+ masih monolithic/scope misleading | `resolved` | EM6-only warning dan non-GO downstream jelas (`D:22`, `D:820-823`; `L:208-209`). |
| N-09 writer-stop continuity tidak runtime-proven | `partial` | Kontrol dinamai (`D:217`, `D:245`) tetapi bukti negatif selama gap dan fencing epoch tidak implementable exact (R2-04). |
| N-10 workspace concurrency/ATTACH unspecified | `partial` | Lifecycle ATTACH dan posture SQLite sekarang specified (`D:310-315`), tetapi lock/fencing continuity protocol belum exact sehingga concurrency control belum terbukti dapat dibangun sesuai klaim. |
| N-11 runtime API breaking change belum berkontrak | `partial` | Kontrak small result/accessor ada (`D:683-717`) tetapi schema descriptor/error/consumer inventory belum exact (R2-13). |
| N-12 memory proof mengabaikan SQLite native/RSS | `partial` | PRAGMA posture, RSS/external/arrayBuffers, ceiling numerik, dan ratio scaling ditambahkan (`D:605-616`, `D:638-647`). Namun `T` hanya dinyatakan bounded (`D:606`) tanpa query shape/index contract; `group_projection` tidak punya index minimum dalam daftar index mengikat (`D:286-308`) padahal final memakai `INSERT ... SELECT` join (`D:410`). Lihat R2-06. |

## 5. Hole baru/tersisa yang diperkenalkan atau belum ditutup amendemen r2

### R2-01 — High/blocking: renewal tidak mendefinisikan apakah report `preconditionEvidenceHash` initial atau current

**Evidence.**

1. Report root yang di-hash memuat `preconditionEvidenceHash`; desain sendiri memasukkannya dalam daftar root input digest (`D:205`), dan implementation baseline memang menaruh field itu sebelum `finishReport` (`M:467-480`).
2. Preflight menghitung satu `preconditionEvidenceHash` deterministic “yang nanti dikonsumsi final” (`D:218-219`).
3. `em6_execution_binding_hash` berisi `preconditionEvidenceHash`, window, backup/drill, artifact hashes (`D:229-230`).
4. Renewal secara eksplisit memakai artifact/window baru (`D:234-239`) dan manifest baru memuat current precondition evidence/window/backup/drill baru (`D:395`); manifest menyimpan initial/current precondition evidence hash (`D:557`).
5. Desain menyatakan renewal tidak mengubah report checksum atau archive replay digest (`D:394-399`), sedangkan hash precondition aktual di HEAD mencakup `executionWindow`, backup id/timestamp, restore drill id/timestamp, dan artifact hashes (`P:272-277`); validator juga membatasi invocation dalam window (`P:188-195`).

**Masalah.** Ada dua model yang sama-sama dapat dipertahankan, tetapi desain tidak memilih satu:

- **Current/final model:** report field berarti precondition evidence artifact yang benar-benar dipakai final. Pada renewal, hash berubah, sehingga report checksum harus direcompute dan klaim invariance `D:399` salah.
- **Initial scan-validation model:** report field berarti precondition evidence saat scan/data binding pertama kali dibuktikan. Report checksum dapat tetap invariant; execution artifact current/final tetap diaudit melalui initial/current execution binding pada manifest. Model ini viable dan mungkin memang dimaksud oleh split data/execution binding, tetapi ia mengubah semantics legacy yang sebelumnya tidak membedakan initial dan final karena renewal tidak ada.

Byte-exact legacy parity tidak dapat memutuskan kasus baru ini karena legacy tidak mempunyai renewal. Line `D:405` juga hanya menyebut `preconditionEvidenceHash` byte-equal dengan workspace/manifest tanpa menyebut initial atau current. Akibatnya renewal test yang diminta lane (`L:91-92`) belum mempunyai expected digest/evidence semantics yang exact.

**Required amendment R3-01.** Owner/desain harus memilih dan menamai field secara exact. Opsi yang paling konsisten dengan klaim invariance adalah initial scan-validation model: tulis bahwa report `preconditionEvidenceHash` membeku pada preflight scan, sementara current/final precondition hash hanya berada di execution binding/manifest/metadata audit. Alternatifnya, pilih current/final model dan wajibkan recompute report digest setelah renewal terakhir, atau larang renewal setelah digest/archive seal. Jangan biarkan klaim invariance dan wording “dikonsumsi final” berdiri tanpa semantics field.

### R2-02 — High/blocking: post-commit recovery memakai data binding/workspace dengan cara yang tidak terdefinisi exact

**Evidence.** Recovery reconcile membaca workspace binding/state/fencing (`D:424`). Cabang success post-commit mensyaratkan immutable report+metadata valid, archive valid, consumption valid, dan “data binding sama” (`D:432`). Workspace absent/corrupt atau binding mismatch fail-closed (`D:437`). Di sisi lain archive adalah authoritative row evidence dan workspace hanya scratch/recovery state/diagnostic (`D:378`).

**Masalah.** `em6_data_binding_hash` adalah identity pre-migration content/input (`D:229`). Setelah final commit, DDL/mutable conversion sudah mengubah database; live recompute tidak dapat menghasilkan binding pre-migration yang sama. Desain tidak menyatakan apakah “sama” berarti:

- recompute live, yang mustahil/akan quarantine false-positive;
- equality terhadap hash tersimpan di workspace/manifest, yang circular bila sumbernya sama-sama artifact recovery;
- atau equality terhadap immutable DB metadata, padahal metadata table tidak menyimpan `em6_data_binding_hash` (`D:571-581`).

Selain itu, jika workspace benar-benar scratch, post-commit recovery seharusnya dapat dilakukan dari immutable DB + sealed archive. Tetapi `D:424`/`D:437` membuat workspace absent/corrupt fatal. Sebaliknya jika workspace memang required evidence, desain tidak menuliskan retention/backup/cleanup lifecycle-nya.

**Required amendment R3-02.** Definisikan post-commit trust chain exact: field immutable DB mana yang menjadi anchor data/execution binding, apakah live recompute dilarang pada `final_committed`, bagaimana manifest/chunks diverifikasi tanpa workspace, dan apakah workspace harus retain sampai evidence package final. Tambahkan state “workspace missing but committed evidence complete” ke decision table.

### R2-03 — High/blocking: archive replay authority belum punya digest equation lengkap untuk non-row inputs

**Evidence.** Payload archive lines memang row object plus newline (`D:469-475`), sedangkan manifest small memang menyimpan binding hashes, initial/current precondition evidence hash, report checksum, per-column counts/hashes, ranges, chains, counts, bytes, dan gzip settings (`D:553-563`). Replay gate diminta merecompute report digest v1 (`D:382-384`). Tetapi report digest juga mencakup root scalar/metadata (`D:205`) dan column summary fields (`D:206`) yang tidak semuanya merupakan row JSONL: conversion-spec identity (`table`/`column`/`rowIdColumn`/`targetColumn`/`mutable`), schema versions, `status`, `foreignKeyCheckPassed`, `stagingCounts`, `preconditionEvidenceHash`, counts, `exactOutputHash`, serta shape pasca-WS-01 seperti `ownerCorrectedCount` (`D:91`). Workspace-derived checksum hanya diagnostic (`D:384`), tetapi desain tidak menyebut authoritative source atau derivation rule untuk scalar/summary itu.

Beberapa nilai mungkin dapat diturunkan: counts/hash kolom dari rows; `preconditionEvidenceHash` dari manifest; spec fields dari conversion engine static; `schemaVersionBefore` dari live prefinal database atau committed immutable report; `stagingCounts` dapat diprediksi karena success coverage memaksa `stagingRows=sourceRows`. Tetapi semua itu saat ini inference implementer, bukan kontrak. Khusus `stagingCounts`, desain tidak menyatakan apakah digest pre-final memakai predicted counts atau measured counts; legacy report mengukur counts setelah staging insert (`M:461-479`). Tanpa equation exact, implementasi dapat secara accidental menghitung digest dari workspace/session state lalu menyebutnya archive replay.

**Failure mode.** Rows valid archive dikombinasikan dengan metadata workspace yang salah masih dapat menghasilkan checksum yang ditulis ke manifest/DB. Atau implementer mencoba derive semuanya dari archive dan menemukan bahwa informasi/aturan tidak lengkap, lalu mengisi sisanya secara ad hoc. Ini mengulang hole F-03 dalam bentuk lebih halus.

**Required amendment R3-03.** Tulis equation digest exact per field:

- mana scalar yang berasal dari prefinal validated execution contract dan bagaimana ia hash-bound;
- mana column summary yang wajib direcompute independent dari archive rows;
- mana spec fields yang berasal dari conversion-spec hash/input inventory/static conversion engine, termasuk shape pre/pasca-WS-01 dan `ownerCorrectedCount`;
- bagaimana `schemaVersionBefore/After`, `status`, `foreignKeyCheckPassed`, dan `stagingCounts` diturunkan/diprediksi/dibuktikan;
- bagaimana `preconditionEvidenceHash` current/final/initial dipilih setelah R3-01;
- negative test yang membuktikan tampering scalar/column summary terdeteksi, bukan hanya row ordering.

### R2-04 — High/blocking: writer-stop continuity dan freshness fence masih berupa nama kontrol, bukan protokol implementable

**Evidence.** Pre-final validation mahal boleh terjadi di luar transaction (`D:401`), sementara final transaction hanya memeriksa token/fencing/hash precomputed (`D:403-405`). Kontrol continuity meminta writer inventory menunjukkan tidak ada writer lain “selama gap crash/resume” (`D:236`) dan re-check pada resume/renewal/pre-final (`D:245`). Artifact existing membuktikan quiet inventory dalam window dan snapshot equality pada saat validasi (`P:211-220`), bukan continuous fence setelahnya. Process-lock primitive existing adalah sidecar SQLite transaction lock (`X:106-160`); ia tidak sendiri mendefinisikan fencing epoch monotonic, persistent owner token, atau larangan writes dari connection yang tidak memakai durable path.

**Failure mode.** Writer lain atau connection noncompliant menulis setelah pre-final validation tetapi sebelum/di dalam final transaction. Cheap equality check membandingkan hash lama yang sudah dihitung, bukan state live, sehingga tidak mendeteksi perubahan. Setelah crash, process ketiga dapat acquire/release lock sebelum resume; resume yang kemudian acquire lock tidak dapat membuktikan negative fact bahwa gap benar-benar quiet.

**Required amendment R3-04.** Tulis fencing protocol exact: persistent monotonic epoch/token di main database atau lock sidecar, kapan epoch di-increment/di-verify, bagaimana writer application ikut difence, apa bukti acceptable untuk gap crash/resume, dan kapan quarantine mandatory. Jika operational writer-stop adalah satu-satunya boundary, nyatakan bahwa final correctness bergantung pada control non-cryptographic itu dan jangan menyebut cheap equality sebagai freshness proof.

### R2-05 — High: “final cheap transaction” masih memuat validation/write linear besar; cheap belum menjadi measurable contract

**Evidence.** Final transaction menjalankan DDL, mutable conversion, `INSERT ... SELECT` staging, staging coverage, FK validation, report/metadata writes (`D:408-413`). Baseline coverage menghitung source/staging rows per table (`M:461-464`) dan `PRAGMA foreign_key_check` (`M:465-466`). Desain sendiri mengakui final transaction tetap besar dan WAL/disk harus diukur (`D:795`).

Ini bukan alasan membatalkan desain, tetapi wording “cheap” tidak cukup. Tidak ada budget numerik atau definisi operasi mana yang diizinkan linear dalam write-lock. Measurement hanya memberi data setelah implementation; ia tidak membuktikan window production feasible.

**Required amendment R3-05.** Klasifikasikan setiap langkah final sebagai constant/logarithmic/linear; pindahkan validation yang dapat dibuktikan pre-final keluar transaction atau justify mengapa harus inside; tetapkan measurement gate numerik/owner threshold sebelum implementation dianggap operasional, bukan hanya “catat durasi”.

### R2-06 — High: memory proof masih mengandalkan asumsi SQLite/native bounded yang belum dikontrakkan

**Evidence.** `T` didefinisikan sebagai SQLite native temporary state bounded oleh query/pragma batch (`D:606`), tetapi tidak ada proof atau query-shape contract. `group_projection` hanya conceptual wide schema (`D:286-289`); daftar index minimum tidak mencakup index join/business-key untuk projection (`D:295-308`). Final insert memakai `INSERT ... SELECT` join source rows ke `group_projection` (`D:410`).

**Failure mode.** Query planner memilih nested loop full scan atau membuat transient B-tree besar karena index tidak ada; memory/temp IO menjadi superlinear atau RSS/native bounded claim gagal meskipun tidak ada array JS. `--max-old-space-size` tidak menolong, seperti diakui desain (`D:638`).

**Required amendment R3-06.** Tulis schema/index exact untuk `group_projection` dan conversion lookup final, expected query plan per staging table, temp-store boundedness assumptions, dan static/explain tests yang gagal bila plan berubah menjadi scan per-row tanpa index.

### R2-07 — High: input inventory versioning/canonicalization belum cukup exact untuk claim “input tidak tercatat tidak boleh memengaruhi hasil”

**Evidence.** Inventory dinyatakan “minimal” (`D:100`). `conversion_spec_hash` dan `em6_input_inventory_hash` hanya disebut “SHA-256 canonical” (`D:112-124`) tanpa menamai canonical algorithm/domain separator/undefined/bigint/error rules. Inventory mencakup schema/app/conversion engine versions (`D:105`) tetapi tidak mencakup Node/JavaScript runtime, SQLite version/compile collation behavior, zlib/gzip implementation untuk artifact integrity diagnostics, atau enforcement mechanism untuk input baru. Selain itu manifest hanya menyimpan hash inventory/spec (`D:556`); layout archive tidak memuat small inventory object itu sendiri (`D:457-476`, `D:553-563`), sehingga evidence package mempunyai commitment tetapi tidak selalu mempunyai inspectable provenance input yang di-commit.

**Failure mode.** Dua implementer dapat memilih canonicalizer berbeda (`stableReportJson` versus `canonicalJson` approval payload) yang berbeda perilaku array holes/bigint/budget, menghasilkan inventory/data-binding hash berbeda walau input sama. Upgrade SQLite/Node yang mengubah ordering/number/string edge behavior tidak ter-bind sebagai input. Auditor yang hanya menerima archive dapat memverifikasi hash tetapi tidak dapat membaca inventory exact yang menyebabkan hash itu tanpa workspace/artifact eksternal.

**Required amendment R3-07.** Definisikan canonical object schema dan algorithm label exact untuk inventory/conversion-spec/data/execution binding; tambahkan runtime/environment version policy; tulis extension/versioning rule untuk input inventory v2 dan bagaimana unknown input fail-closed. Simpan inventory object canonical kecil sebagai manifest sidecar/field atau nyatakan explicitly artifact eksternal mana yang menjadi provenance authoritative.

### R2-08 — High: WS-01 coupling tidak diselesaikan; r2 berkonflik dengan interface `ReadonlyMap` dan hard-bound interpretation

**Evidence.** WS-01 validator direncanakan mengembalikan `ownerMovementCostCorrections: ReadonlyMap` (`W:201-205`). WS-01 juga menyata artifact dibatasi `MAX_ARTIFACT_BYTES` 1 MiB (`W:190-193`) dan mengklaim lookup memory-bounded karena budget itu (`W:347-349`). Sebaliknya desain r2 melarang `ReadonlyMap` total pada path WS-02 dan meminta streaming workspace ingestion (`D:177`, `D:258`); lane menyuruh STOP bila WS-01 final hanya menyediakan map (`L:79-82`).

**Masalah.** R2 tidak memutuskan apakah 1 MiB adalah hard bound numerik sah yang membuat map memory-bounded, atau apakah WS-01 harus diamendemen ke streaming accessor. Dua lane dapat sama-sama “benar” menurut dokumennya tetapi interface akhir tidak kompatibel. Ini adalah sequencing/design hole, bukan sekadar implementasi detail.

**Required amendment R3-08.** Owner/program harus memilih: (a) ratify 1 MiB hard bound dan izinkan bounded map dengan budget memory exact, atau (b) amend WS-01 contract menjadi streaming/count/hash/accessor sebelum WS-02. Tulis keputusan itu di kedua dokumen; jangan biarkan lane 18 menemukannya sebagai STOP runtime.

### R2-09 — Medium/high: relocation protocol tidak punya durable audit home post-commit

**Evidence.** Relocation command menulis relocation event append-only “di workspace/evidence metadata diagnostic” (`D:489`). Namun immutable metadata table hanya memiliki fixed fields dan dilindungi trigger immutable (`D:567-583`); tidak ada relocation event table/field. Workspace retention setelah commit tidak didefinisikan.

**Failure mode.** Archive dipindahkan setelah final commit untuk restore/audit packaging. Tidak ada tempat authoritative yang jelas untuk mencatat relocation. Jika workspace sudah dibersihkan, relocation tidak dapat diaudit; jika metadata immutable diubah, immutable evidence dilanggar.

**Required amendment R3-09.** Tambahkan relocation audit artifact/table/versioned sidecar explicit, atau nyatakan relocation post-commit hanya packaging operation eksternal tanpa DB audit dan verification tetap content-hash-only. Definisikan retention workspace.

### R2-10 — Medium/high: failure-state machine belum ada untuk conversion/cross failure evidence

**Evidence.** Conversion failure menulis/archive diagnostic evidence, replay tetap fail-closed, lalu error kecil dikembalikan dan artifact tidak dikonsumsi (`D:321-327`). Tetapi legal states tidak mencakup `failed_closed`, `conversion_failed_evidence_sealed`, atau terminal failure state (`D:419`). Tidak ada aturan retry/retention/cleanup workspace setelah failure.

**Failure mode.** Implementer tidak tahu apakah workspace failure boleh dipakai ulang setelah owner correction, apakah archive diagnostic harus immutable/retained, atau apakah state terminal mengharuskan workspace baru. Ini memengaruhi operator flow dan disk retention.

**Required amendment R3-10.** Tambahkan failure states dan transition exact, termasuk hubungan owner-correction renewal/data-binding baru, evidence retention, dan apakah failure archive masuk backup/package.

### R2-11 — Medium/high: archive replay tidak mewajibkan pembuktian bahwa JSONL bytes memang canonical v1

**Evidence.** Replay memvalidasi schema/type enum, sequence, ranges/counts/boundaries (`D:382`) tetapi tidak menyebut byte-canonical validation. Layout mengklaim setiap line adalah emitted canonical row object (`D:469`), tetapi archive dijadikan authority; verifier harus dapat menguji claim itu.

**Failure mode.** Bug writer menghasilkan valid JSON dengan key order/whitespace/number spelling noncanonical. Archive self-consistent dan chain valid karena chain memang men-hash raw bytes tersebut; report digest bahkan dapat tetap pass bila replay me-parse lalu me-re-emit canonical object. Akibatnya semua gate internal dapat hijau sementara archive melanggar klaim layout bahwa uncompressed lines adalah canonical v1 bytes. Verifier tidak dapat menyatakan apakah byte storage memang canonical atau hanya semantically parse-equivalent.

**Required amendment R3-11.** Replay/accessor harus mem-parse dan re-emit canonical row atau memakai grammar/byte validator exact, lalu membandingkan byte line asli dengan canonical emission. Tentukan apakah digest memakai raw archive bytes atau canonical re-emission; jangan biarkan ambiguity.

### R2-12 — Medium: chain/manifest edge case zero rows/zero chunks belum didefinisikan

**Evidence.** Chain recurrence dimulai dari `logical_chain0 = sha256(domain)` lalu `logical_chainN` (`D:517-525`), tetapi tidak ada aturan eksplisit untuk archive kosong/zero chunks atau indexing chunk pertama. Production mungkin tidak kosong, tetapi correctness contract seharusnya total.

**Required amendment R3-12.** Definisikan empty-evidence behavior: apakah zero rows valid, bagaimana manifest counts/ranges/chains diserialkan, dan test golden kecilnya.

### R2-13 — Medium: runtime API masih type-sketch, belum compatibility contract lengkap

**Evidence.** `ExactMoneyEm6RunResult` diberi field utama (`D:683-701`), tetapi `ExactMoneyEm6ColumnSummary`, `ExactMoneyEm6EvidenceArchiveDescriptor`, `ExactMoneyEm6WorkspaceDiagnosticDescriptor`, failure error subset, dan quarantine error hanya dijelaskan sebagian (`D:698-711`). Consumer inventory berupa kategori umum (`D:678`).

**Failure mode.** Implementer dapat mengembalikan field berbeda atau menghilangkan data yang dibutuhkan EM7/operator/verifier; TypeScript compile tidak cukup bila descriptor dibaca serialized/ops artifacts. Breaking change tidak benar-benar terversioning lengkap.

**Required amendment R3-13.** Tulis TypeScript interface exact untuk semua descriptor/error/accessor options, serialization JSON versioning, caller inventory file-level, dan migration compatibility tests.

### R2-14 — Medium: EM7+ scope label benar, tetapi batas validasi archive yang wajib dilakukan EM7 sendiri belum exact

**Evidence.** EM7 tetap hash-lock `report_hash` dan hanya disebut perlu “tambahan validation fail-closed” untuk metadata/algorithm/manifest/chain/counts (`D:653-657`). Verifier committed mode dengan tegas menyatakan absence archive pada committed streaming layout adalah failure (`D:663`). Namun integrasi EM7 kemudian hanya menyebut descriptor archive sebagai metadata reference (`D:669-672`). Desain tidak menyatakan apakah EM7 migration sendiri wajib menjalankan committed evidence verification penuh atas chunks sebelum dual-write, atau cukup memeriksa immutable DB metadata/manifest hash dan membiarkan verifier/backup packaging menemukan chunk hilang.

**Failure mode.** Satu implementasi menggagalkan EM7 saat chunk hilang; implementasi lain melanjutkan EM7 karena report hash valid. Keduanya dapat mengklaim mengikuti teks. Ini bukan production GO issue karena scope memang EM6-only, tetapi integration behavior lane menjadi tidak deterministic.

**Required amendment R3-14.** Tulis decision table EM7/verifier untuk metadata-present-archive-missing, metadata-present-archive-valid, metadata-absent-legacy-valid, dan corrupt/unknown metadata; nyatakan explicitly seberapa dalam EM7 wajib memverifikasi chunks sebelum melanjutkan. Ini tidak mengubah scope EM6-only.

### R2-15 — Medium/high: canonical characterization prose dan pinned baseline artifact saling bertentangan untuk scalar success

**Evidence.** Canonical characterization prose menyatakan success fixture mempunyai `schemaVersionBefore`/`schemaVersionAfter` = `25`/`25` (`C:198-200`). Pinned baseline artifact yang menjadi sumber golden menyatakan success fixture `schemaVersionBefore=25` tetapi `schemaVersionAfter=901` (`B:37-40`). Failure fixture memang `25`/`25` (`C:217-218`), jadi ini tampak seperti copy/paste scalar failure ke tabel success. Desain r2 sendiri memakai nilai yang benar (`D:94`).

**Failure mode.** Implementer yang memperlakukan canonical characterization prose sebagai authority dapat “memperbaiki” implementation/golden expectation ke `25/25`, padahal checksum success artifact (`755a...`) dihitung dari report yang memakai `901`. Ini bukan fatal design flaw internal r2, tetapi release packet kontradiktif; golden baseline tidak boleh memiliki dua authority yang berbeda.

**Required amendment R3-15.** Koreksi canonical characterization prose atau nyatakan pinned JSON artifact sebagai satu-satunya authority untuk scalar baseline, lalu tambahkan static consistency test yang membandingkan tabel prose/artifact bila prose tetap dipakai. Ini tidak mengubah verdict `resolved` A-11/N-04 terhadap desain internal, tetapi harus ditutup sebelum implementation dispatch.

## 6. Hal yang sudah benar dan tidak boleh dibuang pada amendemen r3

1. Pemisahan data binding dan execution binding adalah arah yang benar (`D:227-243`); yang belum exact adalah semantics checksum/field execution-specific saat renewal.
2. Archive replay authoritative sebagai gate sebelum final adalah kontrol yang benar (`D:378-387`); ia perlu dibuat exact, bukan dihapus.
3. Logical row chain/artifact byte chain/whole-payload hash terpisah adalah desain yang benar (`D:506-551`).
4. Presence tri-state dan owner-correction sparse contract sudah jauh lebih implementable (`D:80-96`).
5. Memory acceptance sekarang jauh lebih serius karena mencakup RSS/native metrics dan adversarial fixtures (`D:640-647`).
6. Recovery post-commit diakui sebagai first-class state (`D:417-439`); ini harus dipertahankan tetapi trust chain-nya dikoreksi.
7. EM6-only scope warning sudah jelas dan tidak boleh dilemahkan (`D:22`, `D:820-823`).

## 7. Amendemen minimum sebelum implementation freeze boleh dibuka

Implementation freeze harus tetap tertutup sampai minimum berikut masuk desain/lane prompt:

1. **R3-01 renewal/checksum semantics decision** — wajib; ini blocker evidence-semantics langsung.
2. **R3-02 post-commit trust chain** — wajib; termasuk workspace retention/missing semantics.
3. **R3-03 archive replay digest equation** — wajib; exact per field scalar/summary/row.
4. **R3-04 fencing/writer-stop protocol** — wajib sebelum pre-final/final split dianggap correctness control.
5. **R3-08 WS-01 interface decision** — wajib sebelum sequencing implementation; jangan biarkan dua lane incompatible.
6. **R3-06 query/index memory contract** — wajib untuk memory proof selain measurement post hoc.
7. **R3-07 inventory canonicalization/versioning** — wajib untuk byte-stable binding.
8. **R3-09/R3-10/R3-11/R3-13/R3-15** — dapat diamendemen bersamaan, tetapi harus ada sebelum dispatch karena menyentuh relocation, failure recovery, canonical evidence validity, API breaking change, dan authority golden baseline.

R3-05, R3-12, R3-14 penting tetapi sebagian dapat diselesaikan sebagai implementability notes/test gates bila owner menerima risiko operasional; R3-01/R3-02/R3-03 tidak dapat didefer.

## 8. Verification lane docs-only

Perintah wajib: `npm run verify`.

Hasil exact pada worktree final:

1. Run pertama `npm run verify` gagal environmental karena fresh worktree belum memiliki dependencies: `tsc` tidak dikenali (`'tsc' is not recognized as an internal or external command`). Ini failure environment, bukan failure source/test.
2. Remediation yang sama dengan preseden amendemen r2 dijalankan: `npm ci --ignore-scripts`. Hasil: 27 packages ditambahkan, audit 0 vulnerabilities. Perintah ini hanya membuat `node_modules`; `git status` tetap menunjukkan tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
3. Run kedua `npm run verify` **PASS**:
   - `npm run typecheck` (`tsc --noEmit`) pass;
   - `npm run check:exact-money-static` pass dengan output baselined debt yang sudah ada;
   - `npm test` pass: 1941 tests, 1941 pass, 0 fail, duration sekitar 49.1 detik.

Tidak ada klaim pass dibuat sebelum output aktual tersedia.

## 9. Verdict akhir

**NO-GO untuk implementation-readiness.**

Ini bukan penolakan terhadap arsitektur streaming/chunked. Sebaliknya, amendemen r2 membuktikan arah besar dapat diperbaiki dan banyak temuan r1 sudah ditangani serius. Tetapi desain saat ini masih memaksa implementer memilih secara implisit semantics renewal, byte-exact report digest, archive authority, dan recovery correctness. Lane implementation tidak boleh mulai sebelum pilihan tersebut ditulis exact sebagai kontrak dan owner meratifikasi tradeoff yang tersisa.

Production migration tetap jauh dari GO; bahkan setelah desain implementation-ready dan lane EM6 selesai, acceptance hanya EM6-only sampai EM7+ production-scale diukur/diredesain.
