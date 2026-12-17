# Adversarial design review — EM6 streaming redesign

- Lane: `audit-em6-design-adversarial`
- Base commit yang direview: `3b30058`
- Target review: `docs/ops/em6-streaming-redesign-2026-12.md` dan `lane-prompts/post-migration/18-em6-streaming-fix.md`
- Jenis review: adversarial design review, tanpa implementasi
- Freeze compliance: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`
- Notasi: `design:<line>` merujuk ke `docs/ops/em6-streaming-redesign-2026-12.md`; `lane 18:<line>` merujuk ke `lane-prompts/post-migration/18-em6-streaming-fix.md`

## 0. Verdict utama

**NO-GO untuk implementasi dalam bentuk desain saat ini.**

Arah arsitektur besar masuk akal: memindahkan row evidence dari heap ke workspace/chunked archive, mempertahankan digest v1 untuk backward compatibility, men-seal archive sebelum final commit, dan menjaga artifact consumption dalam transaksi final adalah arah yang benar. Ordering invariant column-major juga pada dasarnya dapat dipertahankan. Namun desain ini belum aman untuk dijadikan kontrak implementasi karena ada enam blocker fatal pada correctness evidence, memory proof, resume semantics, dan integrasi WS-01.

Fatal di sini berarti: jika implementer mengikuti dokumen apa adanya, acceptance byte-parity/memory/resume tidak dapat dibuktikan atau sistem dapat menghasilkan evidence yang tidak terikat secara cryptographic/semantic terhadap report yang di-commit. Semua fatal finding memiliki required amendment eksplisit di section 4.

| ID | Temuan fatal | Area |
|---|---|---|
| F-01 | Memory proof invalid karena cross evidence dan owner-correction input diperlakukan seolah kecil padahal worst-case `O(N)` | memory proof |
| F-02 | Crash setelah final commit tetapi sebelum response/recovery tidak punya state machine; `applyMigrations` no-op pada schema 901 dan artifact sudah consumed | resume/crash, atomic transaction |
| F-03 | Report checksum tidak wajib di-recompute dari archive rows; workspace-derived checksum dapat menunjuk archive yang tidak merepresentasikan report | archive hash-chain |
| F-04 | Execution window/artifact binding digabung dengan data binding sehingga resume setelah window expiry atau regenerasi artifact menjadi mustahil/tidak terdefinisi | workspace binding, resume |
| F-05 | Integrasi WS-01/owner-correction belum cukup exact untuk byte parity: input inventory, artifact streaming, field presence, dan conversion-spec hash tidak didefinisikan | byte parity, semantic drift |
| F-06 | `source_row_hash` cash sessions legacy dihitung dari row pasca-DDL yang berisi exact columns baru bernilai `NULL`; scan streaming pra-DDL akan menghasilkan hash berbeda kecuali shape itu disintesis eksplisit | semantic drift |

Temuan nonfatal utama tetap serius dan tercantum di section 5; yang paling penting adalah klaim “legacy embedded row evidence” yang factually wrong, mixing logical chain dan gzip artifact chain, path portability yang kontradiktif, final transaction yang masih menjalankan full semantic validation di dalam write transaction, dan fakta bahwa EM7+ masih monolithic sehingga WS-02 saja tidak membuktikan production migration chain feasible.

## 1. Scope dan validasi anchor HEAD

Anchor utama desain sudah dibaca terhadap HEAD. Ringkasnya:

1. Canonical digest HEAD memang `sha256_utf8(stableReportJson(R))`; `stableReportJson` mengurutkan object keys dengan comparator JS/UTF-16, membuang object properties bernilai `undefined`, mempertahankan array order, menulis bigint sebagai decimal JSON string, dan memakai `JSON.stringify` untuk string/number (`src/db/exact-money-conversion.ts:112-130`).
2. `scanColumn` saat ini memakai `.all()` per kolom, membuat `WorkRow[]`, `outputs[]`, `column.report.rows`, lalu `scanAllColumns` mengikuti `ALL_COLUMNS` (`src/db/exact-money-conversion.ts:371-419`). Klaim monolithic memory benar.
3. Logical column order HEAD adalah `MUTABLE_COLUMNS` lalu `IMMUTABLE_COLUMNS`: items; cash x4; receivable; movements x4; sale x3; payment (`src/db/exact-money-conversion.ts:32-52`). Physical table order yang dipilih desain cocok untuk HEAD, tetapi tidak boleh menjadi hardcode yang mengabaikan WS-01.
4. Failure report HEAD memakai `schemaVersionAfter: before`, `status: failed_closed`, `foreignKeyCheckPassed: false`, `stagingCounts: {}` dan rows = conversion rows plus conditional cross rows (`src/db/exact-money-em6-migration.ts:399-415`). Ini harus dimasukkan eksplisit ke spesifikasi byte parity.
5. Success report HEAD menduplikasi rows di `columns[*].rows` dan top-level `rows`, lalu `insertReportEvidence` hanya menyimpan summary/hash di DB (`src/db/exact-money-em6-migration.ts:467-481`, `418-434`). Tidak ada row-level evidence lengkap yang embedded persistent di DB legacy.
6. `applyMigrations` berjalan dalam `BEGIN IMMEDIATE`, men-set `PRAGMA user_version` sebelum `COMMIT`, rollback pada error, dan langsung return/no-op bila current version sudah sama dengan target (`src/db/schema.ts:746-800`). Ini penting untuk post-commit crash analysis.
7. `validateExactMoneyExecutionArtifacts` membandingkan semantic snapshot artifact dengan `buildExactMoneySemanticSnapshot(db)` secara live (`src/db/exact-money-precondition-artifacts.ts:217-220`). Jika “validasi ulang lengkap” tetap dilakukan di dalam final transaction, maka full semantic scan ikut berada dalam write transaction.
8. `fraud_sale_payment_evidence` memang tidak tercakup `EXACT_MONEY_SEMANTIC_TABLES` (`src/lib/exact-money-semantic-snapshot.ts:8-13`) dan memang dipakai payment staging (`src/db/exact-money-em6-migration.ts:304-318`). Menambah digest terpisah adalah benar, tetapi format digest belum cukup exact.
9. `insertCashSessionStaging` membaca `SELECT * FROM cash_sessions` setelah `EM6_DDL` dieksekusi (`src/db/exact-money-em6-migration.ts:444-458`, especially `331-343`), sementara DDL menambah exact cash columns (`85-91`). EM7 kemudian menghash cash source dengan `CASH_SOURCE_KEYS` yang memang memasukkan exact columns tersebut (`src/db/exact-money-em7-migration.ts:156`, `323-356`). Ini adalah anchor untuk F-06.
10. `validateEm6SemanticEvidence` saat ini memanggil `scanAllColumns`, membangun `flatMap` rows, dan merecompute full report object (`src/db/backup-lane-schema.ts:311-370`). Klaim bahwa verifier monolithic harus direfaktor benar.
11. EM7 masih memakai `.all()`/array rows/hash arrays untuk rebuild/staging dan report (`src/db/exact-money-em7-migration.ts:250-320`, `739-783`). Desain tidak boleh memberi kesan bahwa memperbaiki EM6 saja membuat chain production-scale feasible.
12. Process lock production memang ada di `openDurableKasirDatabase`/`acquireDatabaseProcessLock` (`src/db/durability.ts:106-198`), tetapi serial-integration-lock artifact hanyalah evidence precondition; ia bukan sendirinya mutex runtime yang bertahan setelah crash.

## 2. Verdict per klaim/attack surface

| Attack surface | Verdict desain | Severity | Dasar singkat |
|---|---|---:|---|
| Byte-parity canonical hash | **Fail as written** | **Fatal** | Rules dasar benar, tetapi field presence WS-01, failure scalar exact, undefined-array behavior, dan conversion-spec/input inventory belum exact. Lihat F-05, N-04. |
| Ordering invariant | **Pass with conditions** | Nonfatal | Invariant `column_ordinal,table_row_ordinal` sound untuk HEAD, tetapi collation/key encoding/index contract harus dieksplisitkan. Lihat N-05. |
| Workspace binding | **Fail** | **Fatal** | Binding mencampur data identity, artifact/window identity, dan locator; renewal/resume tidak terdefinisi. Lihat F-04, F-05, N-03. |
| Archive hash-chain | **Fail** | **Fatal** | Chain membuktikan chunk byte integrity, tetapi desain tidak mewajibkan archive rows direplay menjadi report checksum sebelum seal/final. Lihat F-03, N-02, N-06. |
| Atomic final transaction | **Fail** | **Fatal** | Atomicity DB dasar benar, tetapi post-commit recovery tidak terdefinisi; selain itu full precondition revalidation di dalam transaction bertentangan dengan tujuan memindahkan validation keluar. Lihat F-02, N-07. |
| Resume/crash behavior | **Fail** | **Fatal** | Matrix tidak mencakup post-commit/pre-response, window expiry, orphan chunk/manifest reconciliation, atau workspace lock continuity. Lihat F-02, F-04, N-06, N-10. |
| Verifier backward compatibility | **Fail/partial** | Nonfatal high | Klaim embedded legacy evidence salah; verifier memang harus streaming, tetapi compatibility mode harus didefinisikan ulang berdasarkan state dan tidak boleh mencari payload yang tidak ada. Lihat N-01. |
| Gzip determinism | **Partial** | Nonfatal | Desain benar menolak compressed bytes sebagai logical identity, tetapi chain/metadata masih mencampur logical row identity dan artifact-byte integrity. Lihat N-02. |
| Path portability | **Fail** | Nonfatal high | Locator masuk binding untuk mencegah misuse, tetapi tidak ada canonicalization/relocation procedure; absolute/relative/symlink/case variance dapat menghancurkan resume. Lihat N-03. |
| Memory proof | **Fail** | **Fatal** | Proof bergantung pada asumsi cross evidence/correction input kecil yang tidak dibuktikan dan tidak berlaku worst-case. Lihat F-01, N-12. |
| Semantic drift | **Fail** | **Fatal** | Cash post-DDL row shape dan WS-01 owner-correction semantics dapat mengubah hash/digest bila tidak diamendemen exact. Lihat F-05, F-06, N-08/N-09. |

## 3. Temuan fatal

### F-01 — Fatal: memory proof tidak valid untuk worst-case cross evidence dan owner-correction input

**Evidence.** Desain menyatakan “cross evidence jumlahnya kecil” (`docs/ops/em6-streaming-redesign-2026-12.md:112`) dan memory proof hanya memasukkan batch konstan, satu row, metadata, SQLite cache, gzip, dan hash state (`361-402`). Tetapi cross validation dapat menghasilkan satu rejection per sale untuk exact split invalid/partial dan satu rejection per payment allocation untuk fraud conflict; keduanya worst-case `O(N)`, bukan small constant. HEAD pun membangun array `crossEvidenceRejected` sampai seluruh staging selesai (`src/db/exact-money-em6-migration.ts:453-459`). Desain memang menyebut menulis sparse cross evidence dengan checkpoint (`design:231-233`), tetapi tidak menjadikannya invariant memory dan tidak melarang akumulasi array.

Interaksi WS-01 lebih buruk: lane 11 mewajibkan `movementCostOwnerCorrections` masuk EM6 sebagai `ReadonlyMap` ber-key movementId dan row report membawa provenance (`lane-prompts/post-migration/11-scale-cost-evidence-fix.md:95-100`). Jumlah correction dapat linear terhadap movement dirty rows. Jika artifact validator tetap mematerialkan map seluruh corrections, memory bound runtuh bahkan sebelum scan dimulai.

**Serangan/failure mode.** Fixture production-like dengan 100% sale exact-split invalid atau 100% payment fraud conflicts, atau artifact owner-correction untuk ratusan ribu movement. Heap kembali linear terhadap N walaupun conversion evidence sendiri sudah streaming.

**Required amendment A-01 — tambahkan invariant berikut ke section 2.5, 3.3, 3.5, dan 5, dan ganti acceptance memory lane 18:**

> “Cross evidence dan owner-correction evidence harus diperlakukan unbounded `O(N)` kecuali owner memberi hard bound numerik yang ditulis eksplisit di precondition. Tidak ada array/map total untuk cross evidence, owner corrections, fraud evidence, atau correction provenance di JS heap. Cross evidence ditulis ke workspace dalam transaksi batch yang sama yang memproduksinya dan referensi batch dirilis setelah commit. Owner-correction artifact harus berformat chunked/indexed atau dimasukkan ke workspace SQLite dengan lookup per-key; precondition validator tidak boleh mengembalikan `ReadonlyMap` total untuk input yang dapat tumbuh dengan N. Formula memory minimum adalah `O(B × (W + Ctable × R) + R + Xbatch + M + S + G + H)` dengan `Xbatch` hanya correction/cross entries dalam batch aktif, bukan total N. Acceptance wajib mencakup adversarial fixture dengan cross-rejection rate 100% dan owner-correction count besar yang dipilih dari rehearsal measurement, bukan hanya happy path.”

Jika WS-01 tetap memakai `ReadonlyMap` total, sequencing WS-02 harus dianggap blocked dan desain tidak boleh mengklaim memory bounded.

---

### F-02 — Fatal: post-commit crash menghasilkan state sukses yang tidak dapat di-resume/di-report

**Evidence.** Desain menyebut “Crash setelah commit: `user_version` dan immutable report rows adalah authority” (`docs/ops/em6-streaming-redesign-2026-12.md:262`), tetapi berhenti di situ. HEAD `runExactMoneyEm6Migration` hanya mengisi `report` dalam callback migration; bila `applyMigrations` dipanggil lagi ketika `currentVersion === targetVersion`, `applyMigrations` langsung return tanpa menjalankan callback (`src/db/schema.ts:754-756`), sehingga `report === undefined` dan runner throw “did not produce a report” (`src/db/exact-money-em6-migration.ts:493-505`). Artifact consumption sudah committed pada run pertama, sehingga retry normal tidak dapat dan tidak boleh consume ulang artifact yang sama.

**Serangan/failure mode.** Crash/power loss terjadi setelah SQLite `COMMIT` berhasil tetapi sebelum process sempat mengembalikan report/menulis operator output. Ini bukan crash “during final transaction”; tidak ada rollback. Pada restart, database sudah schema 901, report rows immutable ada, archive sealed ada, tetapi command layer melihat migration sebagai failure/no-op. Operator tidak punya prosedur authoritative untuk membedakan “committed successfully” dari “partially consumed artifact”.

**Required amendment A-02 — tambahkan state machine recovery eksplisit ke design section 3.6 dan kill/resume matrix lane 18:**

> “Resume wajib dimulai dengan recovery reconcile sebelum precondition artifact validation: baca `PRAGMA user_version`, immutable report row `slice_id='em6'`, metadata evidence streaming, archive manifest/chain seal, artifact consumption audit marker, dan workspace binding. State legal minimum: `scanning`, `archive_sealed_pre_final`, `final_committed`, `quarantined`. Bila `user_version=901` dan immutable report+metadata+archive manifest/chain valid dengan binding yang sama, lane harus masuk mode `final_committed`: tidak consume ulang artifact, tidak scan ulang, tidak menjalankan DDL ulang; ia membaca committed report/metadata dan mengembalikan descriptor kecil yang sama seperti success response. Bila `user_version=901` tetapi evidence incomplete/mismatch, fail closed ke `quarantined` dengan reason exact. Bila `user_version<901` dan tidak ada consumption marker, resume final transaction boleh memakai archive sealed. Bila ada consumption marker tetapi `user_version<901`, state impossible/corrupt dan harus quarantine.”

Tambahkan fault-injection test **after successful commit before client response/operator output**, selain test during final transaction yang sudah ada.

---

### F-03 — Fatal: archive hash-chain tidak cukup mengikat archive rows ke report checksum

**Evidence.** Desain memperbolehkan report checksum dihitung “streaming dari workspace (atau replay archive yang sudah diverifikasi)” (`docs/ops/em6-streaming-redesign-2026-12.md:241-248`). Workspace bukan authority. Manifest memang menyimpan report checksum, chain digest, counts, dan chunk descriptors (`322-333`), tetapi chain digest hanya membuktikan bahwa file chunk tertentu tidak berubah. Ia tidak membuktikan bahwa sequence row dalam chunk dapat direkonstruksi menjadi logical report object yang digestnya sama dengan report checksum, kecuali verifier benar-benar melakukan replay. Desain baru meminta mode verifier committed evidence melakukan recompute (`416-420`), tetapi tidak menjadikannya pre-seal/pre-final gate.

**Serangan/failure mode.** Bug archive writer mengirim rows dalam order salah, menghilangkan cross rows, salah mem-partisi per-column range, atau menulis row field berbeda tetapi masih valid JSONL. Chunk hashes dan chain tetap internally valid karena dihitung dari bytes yang salah. Jika report checksum berasal dari workspace, final DB immutable metadata menunjuk archive yang bukan representasi row evidence report. Evidence chain tampak sah tetapi semantically terputus.

**Required amendment A-03 — ganti langkah seal di section 3.6/4.2/6.2 dengan kontrak berikut:**

> “Archive adalah authoritative row-level evidence setelah seal. Sebelum manifest final ditulis dan sebelum final transaction dimulai, verifier wajib membaca ulang seluruh archive secara streaming dari disk, decompressing gzip, mem-parse setiap JSONL line, memvalidasi sequence continuity/per-column ranges/counts/schema row type, lalu merecompute report digest v1 memakai duplikasi logical rows persis seperti digest report: pass `columns[*].rows` berdasarkan per-column ranges dan pass top-level `rows` berdasarkan conversion+cross sequence. Digest hasil replay archive harus byte-equal dengan report checksum yang akan dimasukkan manifest dan DB. Workspace-derived checksum hanya boleh menjadi diagnostic cross-check; mismatch apa pun fail closed. `whole_payload_uncompressed_sha256` harus didefinisikan sebagai SHA-256 atas concatenation exact bytes JSONL uncompressed seluruh chunk dalam chunk order, dengan domain label/version, dan disimpan terpisah dari report checksum.”

Tambahkan negative test di mana chunk valid secara gzip/hash tetapi ordering rows salah; test ini harus gagal sebelum final commit.

---

### F-04 — Fatal: execution-window binding membuat resume tidak terdefinisi setelah expiry/regenerasi artifact

**Evidence.** Desain memasukkan execution window, backup/drill ids, artifact hashes, dan semantic/fraud digest ke satu `em6_input_binding_hash` (`docs/ops/em6-streaming-redesign-2026-12.md:150-160`). Existing precondition validator membatasi window maksimal 24 jam dan menolak invocation di luar window (`src/db/exact-money-precondition-artifacts.ts:188-195`). Scan/archive production dapat berjam-jam; bukti scaling yang dikutip desain sendiri sudah menunjukkan evidence-only lower bound puluhan menit sebelum streaming overhead/disk final. Jika crash terjadi dekat akhir window, resume setelah `endsAt` akan gagal validasi. Jika owner membuat artifact/window baru sementara data tidak berubah, binding berubah dan workspace harus di-quarantine menurut desain, sehingga semua scan hilang.

**Serangan/failure mode.** Scan 10 jam selesai, crash saat archive seal pada menit sebelum `endsAt`. Operator restart 5 menit kemudian: artifact validation fail karena invocation time di luar window. Artifact baru dibuat setelah backup/drill refresh; data content sama tetapi binding berubah. Desain memaksa restart dari nol. Ini mengingkari acceptance “resume tidak mengulang seluruh scan dari nol” pada skenario operasional yang paling mungkin.

**Required amendment A-04 — pecah binding menjadi dua layer dan tambahkan renewal protocol:**

> “Definisikan `em6_data_binding_hash` dan `em6_execution_binding_hash` secara terpisah. `em6_data_binding_hash` berisi installation id, schema/app/conversion-engine version, semantic snapshot checksum, fraud payment input digest, seluruh input evidence/content digests termasuk owner-correction artifact content digest bila ada, conversion-spec hash, algorithm labels, dan canonical database identity; ia tidak berisi execution window timestamps, artifact file locator, atau backup/drill timestamps. `em6_execution_binding_hash` berisi `preconditionEvidenceHash`, execution window, backup/drill identifiers+timestamps, artifact hashes, actor/process/policy version, dan diagnostic locator. Workspace resume hanya memerlukan `em6_data_binding_hash` sama. Renewal execution evidence boleh dilakukan dengan artifact/window baru selama data binding sama, writer-stop continuity terbukti, backup baru merepresentasikan data binding yang sama, dan owner approval renewal tercatat. Renewal mengganti `em6_execution_binding_hash` pada checkpoint berikutnya sebagai event auditable, bukan menghapus scan. Jika data binding berubah atau continuity tidak dapat dibuktikan, workspace fail closed/quarantine.”

Lane prompt harus menambah kill/resume test “window expiry followed by valid renewal with unchanged data binding” dan “renewal attempt after data change must quarantine”.

---

### F-05 — Fatal: byte parity pasca-WS-01 belum implementable karena input/presence contract tidak exact

**Evidence.** Desain benar menyebut baseline harus pasca-WS-01 bila WS-01 merge (`docs/ops/em6-streaming-redesign-2026-12.md:57`, `501`) dan workspace memiliki “optional owner-correction provenance fields persis seperti baseline WS-01 bila sudah ada” (`191-199`). Tetapi ini belum cukup untuk implementasi:

1. `stableReportJson` membuang property object yang `undefined` (`src/db/exact-money-conversion.ts:121-123`). SQLite nullable columns tidak dapat membedakan “field absent/undefined” dari “field present with null” tanpa presence bitmap atau canonical sparse representation.
2. Lane 11 mengubah outcome/report shape dengan `owner_corrected` dan hash/reason/provenance fields (`lane-prompts/post-migration/11-scale-cost-evidence-fix.md:95-100`). Desain tidak mendefinisikan tri-state presence, ordering array/field exact, atau bagaimana correction lookup memengaruhi evaluation.
3. `conversion-spec hash` disebut sebagai input binding (`design:157`) tetapi tidak didefinisikan. Tidak ada inventory eksplisit table/artifact yang dapat memengaruhi conversion: conversion specs, exact columns existing, fraud payment evidence, owner correction artifact, app/conversion algorithm version.
4. `fraud_payment_input_digest` hanya disebut “canonical database row encoding” (`design:155`); domain separator, bigint encoding, column set, ordering collation/type encoding, dan versioning tidak exact.

**Serangan/semantic drift.** Dua implementasi yang sama-sama “mengikuti desain” dapat menghasilkan digest berbeda karena satu menulis field optional sebagai `null`, yang lain menghilangkannya; atau karena fraud digest memakai encoding berbeda. Owner-correction artifact dapat berubah tanpa terdeteksi sebagai input bila artifact hash tidak masuk data binding secara eksplisit.

**Required amendment A-05 — tambahkan input inventory dan emitter schema contract sebelum implementation freeze dibuka:**

> “Sebelum implementasi WS-02, dokumen harus memuat `em6-input-inventory/v1`: daftar exact table/column/artifact/code-version yang menjadi input conversion, dengan untuk setiap input salah satu dari (a) semantic snapshot table digest, (b) domain-separated table digest tersendiri, atau (c) artifact content hash/version. Fraud payment digest harus dispesifikasikan exact: domain separator `kasir-sendiri/em6-fraud-payment-input/v1\0`, row order `ORDER BY allocation_id` dengan collation/type asli SQLite, canonical database row encoding yang sama dengan `canonicalExactMoneyDatabaseRow`, bigint encoding exact, dan digest chain per-row. `conversion-spec hash` harus hash canonical dari seluruh conversion specs termasuk table/column/rowId/target/scale/nullability/mutability/existingExactColumn/owner-correction semantics version. Untuk setiap optional report field, workspace harus menyimpan presence bitmap/enum tri-state (`absent`, `null`, `value`) atau canonical sparse-object bytes; emitter tidak boleh menebak dari SQL NULL. Golden vectors wajib mencakup owner_corrected, rejected, already_exact, null_preserved, absent-field, dan explicit-null-field rows.”

Jika WS-01 belum final, lane 18 harus benar-benar STOP; jangan mengimplementasikan writer/workspace yang nanti harus diubah retroaktif.

---

### F-06 — Fatal: cash `source_row_hash` akan drift karena row shape legacy adalah post-DDL shape

**Evidence.** HEAD menjalankan `db.exec(EM6_DDL)` sebelum staging (`src/db/exact-money-em6-migration.ts:444-458`). `EM6_DDL` menambah `opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, dan `difference_minor` ke `cash_sessions` (`85-91`). `insertCashSessionStaging` kemudian membaca `SELECT * FROM cash_sessions ORDER BY id` dan menghitung `rowEvidenceHash(row)` (`326-344`). Karena mutable conversion tidak mengisi cash exact columns (`applyMutableConversions` hanya items/receivable, `229-237`), hash legacy memasukkan empat properti exact baru bernilai `NULL`.

EM7 bergantung pada behavior ini secara halus: `CASH_SOURCE_KEYS` memuat legacy keys plus empat exact keys tersebut (`src/db/exact-money-em7-migration.ts:156`) dan membandingkan `rowEvidenceHash(pick(source,CASH_SOURCE_KEYS))` dengan staging `source_row_hash` (`323-356`).

Desain streaming memindahkan staging projection sebelum final DDL (`docs/ops/em6-streaming-redesign-2026-12.md:222-235`, `250-257`). Jika implementer membaca full source row pra-DDL, object tidak punya empat key exact; `stableReportJson` menghilangkan absent/undefined property, sehingga hash berbeda dari legacy/EM7 expectation.

**Serangan/semantic drift.** Migration streaming dapat selesai dengan report digest EM6 sama — karena `source_row_hash` staging tidak masuk report digest — tetapi EM7 kemudian fail dengan source hash mismatch atau, lebih buruk, implementer “memperbaiki” EM7 dan diam-diam mengubah evidence chain semantics.

**Required amendment A-06 — tulis exact row-shape contract untuk staging projection:**

> “Untuk setiap staging table, `source_row_hash` harus didefinisikan sebagai hash atas legacy post-DDL source row shape yang sama dengan HEAD, bukan atas row pra-DDL apa adanya. Untuk `cash_sessions`, projection harus mensintesis empat key `opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor` dengan SQL NULL sebelum hashing bila scan dilakukan sebelum DDL. Untuk movements/sale_documents/payment_allocations, dokumen harus menyebut exact key set final yang dipakai EM7 (`*_SOURCE_KEYS`) dan membuktikan bahwa EM6 DDL tidak mengubah shape selain cash. Dilarang mengubah EM7 untuk menyesuaikan hash baru tanpa owner-approved digest/evidence-chain decision. Golden test wajib membandingkan `source_row_hash` legacy vs streaming untuk cash open/closed/null variants.”

## 4. Required amendments tambahan yang harus masuk dokumen sebelum implementasi

Amendments A-01 sampai A-06 adalah blocker fatal. Amendments berikut tidak semuanya fatal sendiri, tetapi harus ditambahkan agar desain implementable dan tidak misleading.

### A-07 — Pecah validation akhir menjadi pre-final dan in-transaction consumption

Desain mengklaim scan/validation/archive terjadi sebelum final transaction (`design:15`, `239-249`), tetapi juga meminta “validasi ulang precondition lengkap” di dalam final transaction (`250-254`). Validator existing melakukan live semantic snapshot scan penuh (`src/db/exact-money-precondition-artifacts.ts:217-220`). Ini kontradiksi langsung.

Tambahkan teks:

> “Full semantic/fraud/content validation terakhir dilakukan pre-final sebelum `BEGIN IMMEDIATE`, setelah archive seal, sedekat mungkin dengan final transaction dan di bawah writer-stop/process-lock continuity. Di dalam final transaction hanya dilakukan consumption artifact dan cheap equality check terhadap precomputed `em6_data_binding_hash`/`preconditionEvidenceHash` plus state markers; full scan tidak boleh berada dalam write transaction. Jika owner menolak pemisahan ini dengan alasan freshness cryptographic, maka dokumen harus merevisi klaim scaling/final transaction dan mengukur full validation scan sebagai bagian eksplisit dari write-lock time.”

### A-08 — Koreksi verifier backward compatibility

Klaim desain bahwa verifier legacy boleh “membaca evidence lama yang memang embedded” (`design:420`) salah. Legacy DB hanya menyimpan report summary/column hashes/rejected rows, bukan row evidence lengkap. Ganti dengan:

> “Legacy compatibility hanya berarti: (a) metadata streaming absent dikenali eksplisit sebagai legacy layout; (b) verifier dapat semantic-recalculate dari live dual-write state bila state masih valid; atau (c) verifier menolak dengan reason bahwa row-level evidence legacy tidak portable/tersedia. Tidak ada mode yang berpura-pura membaca embedded rows karena rows tidak pernah dipersist lengkap di DB.”

### A-09 — Pisahkan logical row chain dari gzip artifact chain

Desain sudah benar bahwa logical identity adalah uncompressed canonical rows (`design:333`, `499`), tetapi `chain_digest` mencampur uncompressed dan compressed hashes (`303-322`), lalu metadata hanya punya satu `chain_digest` (`346`). Tambahkan:

> “Simpan dan beri nama terpisah `logical_row_chain_digest` (uncompressed canonical JSONL/sequence identity) dan `artifact_byte_chain_digest` (compressed gzip byte integrity). Report checksum tidak boleh bergantung pada compressed bytes. Verifier harus dapat menyatakan secara terpisah: logical rows valid tetapi artifact packaging corrupt/recompressed.”

### A-10 — Definisikan path/artifact-root portability

Tambahkan canonical path contract:

> “Archive locator adalah logical relative path dari artifact root dan tidak identity. Artifact root tidak boleh masuk digest. Path harus dinormalisasi Unicode/NFC, forward slash, no `..`, no absolute drive/UNC, no symlink escape, dengan case policy platform eksplisit. Database locator hanyalah diagnostic execution binding. Relokasi database/archive diperbolehkan hanya melalui command `relocate-evidence` yang verify content/data binding lalu menulis relocation event; scan tidak otomatis gagal hanya karena spelling path berubah. Jika owner memilih hard-pin path demi anti-misuse, dokumen harus menyatakan workspace non-portable sebagai tradeoff dan acceptance harus mencerminkannya.”

### A-11 — Lengkapi canonical byte micro-contract

Tambahkan aturan exact berikut ke section 2.2:

- array hole/`undefined` element pada baseline membuat `stableReportJson` throw; writer streaming harus memiliki behavior sama atau reject input sebelum emission;
- failure report scalar exact: `schemaVersionAfter=schemaVersionBefore`, `status='failed_closed'`, `foreignKeyCheckPassed=false`, `stagingCounts={}`; success exact: `schemaVersionAfter=901`, `status='pass'`, `rejectedRows=0`;
- cross rows adalah sparse heterogeneous objects dan tidak masuk `columns[*].rows`;
- presence/null/absent rules dari A-05;
- manifest canonicalization menghilangkan hanya root property `manifestHash`, bukan nested property kebetulan bernama sama.

### A-12 — Lengkapi ordering/index/keyset contract

Ordering invariant sendiri sound, tetapi tambahkan:

> “Workspace logical iterator memerlukan covering index `(column_ordinal,table_row_ordinal)` dan checkpoint scan index per table `(rowId typed order)`. Keyset pagination harus memakai typed key dan collation SQL yang sama dengan `ORDER BY rowIdColumn`; encoding key harus membedakan integer bigint dan text secara eksplisit. Regression tests wajib mencakup integer `1,2,10`, text refs numeric-looking, Unicode/case, dan null/duplicate rejection walau schema PK saat ini seharusnya mencegahnya.”

### A-13 — Lengkapi archive manifest/state reconciliation

Tambahkan exact definitions untuk:

- heterogenous row typing: conversion rows vs cross rows dibedakan oleh sequence ranges/schema, bukan heuristic keys;
- chunk-size/config changes setelah partial archive: forbidden atau versioned explicitly;
- crash after chunk rename before checkpoint, after manifest rename before `archive_state`, dan sealed files without DB metadata: detect, verify byte-for-byte, lalu adopt or quarantine; never overwrite silently;
- whole-payload hash dari A-03;
- fixed chunk constants atau operator-selectable constants yang disimpan in manifest dan binding resume.

### A-14 — Tambahkan workspace/process concurrency dan ATTACH lifecycle

Tambahkan:

> “Workspace harus punya SQLite/process lock exclusive dan owner token di `session_meta`; dua invocation dengan binding sama tidak boleh menulis bersamaan. `ATTACH` workspace harus dilakukan sebelum `BEGIN IMMEDIATE` atau lifecycle detach/retry dieksplisitkan karena ATTACH/DETACH bukan bagian transactional rollback SQLite. Workspace journal/synchronous/checkpoint policy harus ditulis; corrupt workspace fail closed, tidak auto-delete.”

### A-15 — Ukur final transaction/lock/WAL secara eksplisit

Desain sudah mengakui final transaction besar (`design:498`), tetapi acceptance hanya memory/scale umum. Tambahkan measurement wajib: final write-lock duration, semantic/fraud revalidation time (inside vs outside transaction), WAL bytes, checkpoint time, `INSERT ... SELECT` time per table, rollback time on forced failure, dan maximum artifact/window slack. Tanpa ini claim operational feasibility belum evidence-backed.

### A-16 — Nyatakan scope EM6-only dan blocker EM7+ secara eksplisit

Lane 18 acceptance dapat dibaca seolah chain migration production-scale menjadi feasible. Padahal EM7 masih membangun arrays rows/hash/proofs dan `.all()` besar. Tambahkan warning di lane prompt dan design acceptance:

> “Acceptance scale/memory dalam lane ini adalah EM6-only kecuali dinyatakan lain. EM7/EM8/EM9/EM10 chain tests hanya correctness small-fixture. WS-02 tidak menghapus kebutuhan measurement/redesign downstream. Ringkasan final harus menyebut bahwa production migration chain belum terbukti feasible meskipun EM6 streaming lulus.”

### A-17 — Jadikan writer-stop continuity runtime control, bukan hanya artifact prose

Desain mengakui revert-to-identical attack berada di luar threat model (`design:162`). Tetapi lane harus menyatakan control positif minimum: migration process memakai durable process lock selama seluruh scan/final, writer inventory re-check pada resume/renewal, dan abort/quarantine bila continuity lock hilang atau writer baru terdeteksi. Kalau tidak, binding hash hanya mendeteksi net change, bukan pelanggaran procedural yang mengubah lalu mengembalikan data.

### A-18 — Definisikan runtime API compatibility

Lane prompt meminta error/result object kecil dengan descriptor/accessor streaming (`lane 18:66-69`). Ini adalah breaking API change dari `ExactMoneyEm6Report` yang saat ini berisi rows. Tambahkan versioning/caller contract: tipe result baru, siapa consumer production CLI/tests, cara akses checksum/count/archive descriptor, dan apakah `error.report.rows` sengaja dihapus. Jangan biarkan implementer menemukan ini di tengah refactor.

## 5. Temuan nonfatal yang tetap harus diperbaiki

| ID | Severity | Temuan | Verdict |
|---|---:|---|---|
| N-01 | High | “Legacy embedded evidence” factually wrong. | Nonfatal tetapi wajib koreksi karena mengarahkan verifier ke mode impossible. |
| N-02 | High | Logical chain dan compressed artifact chain tercampur. | Nonfatal; chain masih berguna, tetapi semantik verification ambigu. |
| N-03 | High | Path locator binding bertentangan dengan portability dan tidak canonical. | Nonfatal untuk correctness bila fail-closed, tetapi mengalahkan tujuan resume pada restore/copy workflows. |
| N-04 | High | Canonical micro-contract incomplete. | Nonfatal untuk fixture sederhana, fatal praktis bila digabung WS-01; lihat F-05. |
| N-05 | Medium | Ordering invariant tidak menyebut index/collation/typed-key details. | Nonfatal; direction benar dan bisa diamendemen. |
| N-06 | High | Filesystem-vs-SQLite crash reconciliation archive/workspace belum exact. | Nonfatal untuk happy path, tetapi resume matrix tidak lengkap. |
| N-07 | High | Full validation dalam final transaction bertentangan dengan desain dan memperbesar lock/window risk. | Nonfatal sebagai correctness issue di bawah writer-stop, tetapi scaling claim tidak valid tanpa A-07/A-15. |
| N-08 | High | EM7+ masih monolithic; scope EM6-only dapat misleading. | Nonfatal untuk desain EM6 itu sendiri, fatal untuk ekspektasi program bila tidak dilabeli. |
| N-09 | Medium | Writer-stop continuity tidak runtime-proven setelah crash/resume. | Nonfatal dalam threat model yang diakui, tetapi harus eksplisit untuk operasi produksi. |
| N-10 | Medium | Workspace concurrency/ATTACH lifecycle tidak dispesifikasikan. | Nonfatal implementability issue. |
| N-11 | Medium | API compatibility error/result kecil adalah breaking change yang belum diberi contract. | Nonfatal tetapi harus didokumentasikan. |
| N-12 | High | Memory proof tidak menghitung SQLite native temp memory/page cache/query planner dan `--max-old-space-size` tidak membatasi RSS/native memory. | Nonfatal bila acceptance mengukur `rss/external/arrayBuffers` dan PRAGMA budgets; harus ditambahkan. |

## 6. Hal yang sudah benar dan tidak boleh dibuang saat amendment

1. Mempertahankan digest v1 byte-exact adalah keputusan compatibility yang benar; duplikasi logical rows memang harus dipertahankan sampai owner-approved v2.
2. Memisahkan physical row-major scan dari logical column-major iterator adalah arah yang benar.
3. Batch workspace transaction untuk evidence+cursor/checkpoint adalah pola resume yang benar.
4. Archive seal sebelum final transaction lebih baik daripada menunjuk artifact yang belum lengkap.
5. Artifact consumption harus tetap dalam final DB transaction agar rollback ikut rollback.
6. Menambah digest untuk `fraud_sale_payment_evidence` memang perlu karena table itu tidak tercakup semantic snapshot formatVersion 2 tetapi dipakai cross validation.
7. Menolak compressed gzip bytes sebagai logical identity adalah benar.
8. Tidak menjadikan workspace runtime overlay/authority adalah boundary yang benar; justru karena itu archive replay gate di A-03 wajib.

## 7. Rekomendasi keputusan owner/program

1. **Jangan dispatch lane implementasi 18 sebelum A-01 sampai A-06 dimasukkan ke design/lane prompt.** A-07 sampai A-18 dapat dimasukkan dalam amendment yang sama; beberapa adalah implementability details, tetapi menghilangkannya akan mengulang ambiguity yang sama.
2. Sequencing WS-01 harus diputuskan dulu. Jika lane 11 belum final, lane 18 harus STOP sesuai promptnya, bukan membuat golden baseline imajiner.
3. Program R2 harus mengubah wording ekspektasi: WS-02 hanya menghapus blocker EM6. Production GO masih membutuhkan measurement/redesign EM7+ atau bukti bahwa downstream tidak monolithic pada scale target.
4. Owner perlu memilih tradeoff path portability: hard-pin locator fail-closed versus relocation protocol berbasis content hash. Desain saat ini implicitly memilih hard-pin tetapi tidak menyatakannya sebagai keputusan.
5. Owner perlu menyetujui renewal protocol execution window. Tanpa itu, resumability hanya berlaku dalam satu window artifact dan acceptance resume terlalu sempit untuk operasi produksi.

## 8. Verdict akhir

Desain ini **secara konsep layak dijadikan basis** setelah diamendemen, tetapi **secara literal tidak boleh diimplementasikan**. Ordering invariant dan direction streaming/chunking adalah bagian yang kuat. Enam fatal flaws di atas bukan alasan membuang arsitektur; mereka adalah kontrak minimum yang harus ditulis agar implementasi tidak menghasilkan evidence palsu, memory OOM ulang, atau state sukses yang tidak dapat dipulihkan.
