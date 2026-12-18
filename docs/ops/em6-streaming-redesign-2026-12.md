# Desain rekayasa ulang EM6 streaming/chunked untuk skala produksi

Tanggal: 2026-12
Status: **desain diamendemen r3 setelah adversarial r2 NO-GO; belum ada implementasi; implementation freeze tetap tertutup sampai owner gate Patrick**
Prioritas: **P0 pre-migration blocker**
Batas lane ini: desain saja. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Keputusan desain

EM6 harus diubah dari pipeline monolitik menjadi pipeline **streaming, chunked, resumable** sebelum production migration dijadwalkan. Keputusan mengikat desain ini:

1. **Digest report tetap byte-exact dengan format lama** bernama `em6-legacy-canonical-json-sha256-v1`. Streaming mengubah cara byte canonical dihasilkan, bukan logical payload yang di-hash. Digest v2 hanya boleh ada melalui owner-approved algorithm versioning terpisah; desain ini tidak mengambil jalan itu.
2. **Heap JavaScript bounded; disk boleh linear.** Row evidence, checkpoint, dan staging metadata dipindah ke SQLite workspace sidecar plus archive chunk. Tidak ada array/string/report object sebesar seluruh evidence di memory.
3. **Canonical ordering dipisahkan dari physical ingestion.** Scan sumber boleh row-major per table untuk menghindari membaca table yang sama berkali-kali, tetapi logical evidence tetap column-major mengikuti `ALL_COLUMNS` dan row order lama.
4. **Final migration tetap atomic.** Scan/validation/archive terjadi sebelum transaksi final; konsumsi precondition artifact, DDL, mutable conversion, staging insert, report summary, dan metadata evidence berada dalam satu transaksi SQLite final.
5. **Archive row evidence adalah bagian evidence chain.** Report hash tetap anchor utama, tetapi payload row-level besar disimpan sebagai JSONL gzip chunks dengan manifest hash-chaining. Hash manifest/chain disimpan immutable di database.
6. **Verifier harus streaming juga.** Memperbaiki migrasi tanpa memperbaiki verification hanya memindahkan OOM dari migration ke backup/audit verification.
7. **Input inventory adalah kontrak exact.** Semua table, artifact, code/conversion-spec version, dan digest domain yang dapat mengubah conversion/evidence harus tercantum dalam `em6-input-inventory/v1`; input yang tidak tercatat tidak boleh memengaruhi hasil.
8. **Data binding dan execution binding dipisah.** Resume mengikat content/data identity, bukan timestamp window atau spelling path. Renewal execution evidence dimungkinkan sebagai event auditable selama data binding dan writer-stop continuity tetap sama.
9. **Archive yang sudah sealed adalah authoritative row-level evidence.** Sebelum manifest final dan final transaction, seluruh archive dibaca ulang dari disk dan direplay streaming menjadi report digest v1; checksum workspace hanya diagnostic cross-check.
10. **Recovery adalah state machine eksplisit.** Resume dimulai dengan reconcile `user_version`, immutable report, metadata, archive seal, artifact consumption marker, dan workspace state. Post-commit/pre-response crash harus kembali sebagai `final_committed`, bukan no-op/failure.
11. **Acceptance lane ini EM6-only.** EM7/EM8/EM9/EM10 chain small-fixture harus tetap valid, tetapi desain ini tidak mengklaim downstream production-scale feasible atau memberi production GO.

Desain ini tetap dibutuhkan walaupun owner memilih archive-cutoff. Analisis cutoff merekomendasikan **14 hari kalender** sebagai hot window awal, tetapi pada envelope tinggi tetap menghasilkan ±56k sale documents dan ±562k core rows; itu jauh di atas success proof 3k dan masih memerlukan EM6 yang memory-safe. Archive-cutoff mengurangi volume, bukan menghapus blocker correctness streaming.

## 0.1 Amendemen r3 authoritative — kontrak exact yang menutup review r2

Subsection ini adalah bagian normatif desain, bukan changelog. Jika prose lama di section lain tampak lebih longgar, subsection ini menang untuk hal yang diamendemen. Traceability review lengkap ada di `docs/reviews/em6-design-amendments-r3-2026-12.md`.

### R3-01. Renewal/checksum semantics: initial scan-validation model dipilih

Report root field legacy `preconditionEvidenceHash` **dibekukan pada preflight scan-validation pertama** yang membangun workspace/data binding. Field ini berarti hash evidence artifact yang pertama kali memvalidasi scan dan content binding; ia bukan hash artifact current/final setelah renewal. Nama field tidak diubah karena digest v1 byte-exact.

Definisi tambahan yang wajib dipakai di seluruh workspace/manifest/metadata/result:

- `initialPreconditionEvidenceHash`: nilai yang masuk report root `preconditionEvidenceHash` dan tidak berubah oleh renewal;
- `currentPreconditionEvidenceHash`: hash artifact current yang benar-benar divalidasi/dikonsumsi pada attempt final;
- `initialExecutionBindingHash` dan `currentExecutionBindingHash`: binding execution yang dihitung dari evidence current pada saat initial/renewal-final sesuai algorithm label yang sama.

`em6_execution_binding_hash` tanpa qualifier di prose lama berarti **current** execution binding hash. Renewal hanya legal bila `em6_data_binding_hash` byte-equal dan row payload/archive digest tidak berubah. Manifest wajib menyimpan initial dan current precondition/execution binding hash plus append-only renewal events. Immutable DB metadata wajib menyimpan keduanya. Final transaction wajib memeriksa tiga equality terpisah: report/manifest initial precondition hash sama, current precondition artifact hash sama dengan manifest current, dan current execution binding hash sama dengan token pre-final. Dengan model ini klaim invariance report checksum across renewal benar karena checksum memakai initial hash, sedangkan audit final execution memakai manifest/current binding/metadata.

### R3-02. Post-commit trust chain dan workspace retention

Post-commit trust anchor adalah **immutable database report + immutable streaming metadata + sealed archive**, bukan live recompute dan bukan workspace. Setelah `final_committed`:

1. live recompute `em6_data_binding_hash` dari database yang sudah dimigrasi **dilarang** sebagai recovery test karena input pre-migration memang telah berubah;
2. recovery membaca immutable report row dan metadata streaming, lalu memverifikasi `report_hash`, `manifest_hash`, logical/artifact/whole-payload chain, counts, byte totals, `em6_data_binding_hash`, initial/current execution binding hash, dan initial/current precondition evidence hash;
3. manifest diverifikasi terhadap metadata immutable; chunks diverifikasi terhadap manifest/chain; artifact consumption marker diverifikasi terhadap current execution binding pada final commit dan current precondition evidence hash;
4. workspace boleh dibaca hanya sebagai diagnostic cross-check. Workspace absent sesudah immutable DB+archive valid **tidak** menggagalkan `final_committed`; workspace corrupt setelah evidence committed lengkap dicatat sebagai diagnostic quarantine-review tetapi tidak mengubah committed success response. Sebelum commit, workspace tetap required recovery state dan corrupt/absent berarti fail-closed;
5. jika immutable report, metadata, manifest/chunks, consumption marker, atau binding inconsistent, state adalah `quarantined`; tidak ada fallback live-scan, repair, atau delete otomatis.

Workspace pre/post-commit harus diretain sampai evidence package final (manifest, chunks, inventory/spec/execution-contract sidecars, relocation sidecar bila ada, dan backup/package verification) selesai diverifikasi. Setelah itu workspace hanya diagnostic besar dan boleh dihapus hanya melalui operator/owner-approved cleanup manual; ia bukan trust anchor post-commit. Retention workspace tidak boleh menggantikan retention archive.

### R3-03. Archive replay digest equation exact

Archive replay authority merekonstruksi logical report v1 dari sumber berikut; tidak ada field yang boleh diisi ad hoc dari session memory:

| report field/group | authoritative derivation untuk replay |
|---|---|
| `formatVersion`, `laneLocalSchemaVersion`, `sliceId` | constant conversion-engine versioned yang hash-bound oleh `conversion-spec.json`/`input-inventory.json` sidecar dan manifest algorithm labels |
| `schemaVersionBefore` | nilai source `user_version` yang divalidasi preflight dan disimpan dalam execution contract/manifest; final transaction harus byte-equal atau abort |
| `schemaVersionAfter` | `901` untuk success; byte-equal `schemaVersionBefore` untuk conversion/cross failure, sesuai legacy scalar contract |
| `status` | `pass` hanya bila tidak ada conversion/cross rejection dan projected staging coverage complete; selain itu `failed_closed` |
| `foreignKeyCheckPassed` | `true` untuk success projected final; `false` untuk failure report sesuai legacy scalar contract |
| `stagingCounts` | untuk success, projected dari validated `group_projection` counts per table dengan invariant `stagingRows=sourceRows`; final transaction mengukur actual counts dan harus byte-equal atau rollback/quarantine. Untuk failure, `{}` exact |
| `preconditionEvidenceHash` | `initialPreconditionEvidenceHash` dari manifest/execution contract sesuai R3-01 |
| per-column spec fields (`table`, `column`, `rowIdColumn`, `targetColumn`, `mutable`) | conversion-spec object hash-bound pada `conversion-spec.json` sidecar; report `mutable` berarti `reportMutableEffective` (termasuk override cash sessions), bukan raw spec `mutable`, dan tidak boleh diambil dari mutable implementation singleton tanpa memverifikasi hash |
| per-column counters | recompute independent dari archive rows per column range, termasuk owner-corrected count pasca-WS-01 |
| `exactOutputHash` per column | recompute streaming dari archive rows memakai logical entry shape legacy exact; hash ini masuk report digest v1. `sourceHash` untuk persistence/evidence metadata juga direcompute dari rows, tetapi tidak masuk report digest kecuali baseline canonical column object memang memuatnya |
| `rows` pada `columns[*]` dan top-level `rows` | archive canonical rows pada sequence ranges, dengan duplikasi logical v1 dipertahankan |
| cross rows | suffix archive sequence menurut row type/cross sequence manifest |
| `rejectedRows` | recompute sebagai jumlah conversion+cross rows dengan outcome rejected sesuai logical report |

`conversion-spec.json` dan `input-inventory.json` adalah small canonical sidecars wajib dalam evidence archive; manifest menyimpan SHA-256 byte hash keduanya. Execution contract kecil immutable yang memuat scalar replay prefinal (`schemaVersionBefore`, projected staging counts, data/input/spec binding hashes, initial precondition/execution binding hash, initial validation timestamp/fencing epoch) juga disimpan sebagai canonical sidecar `execution-contract.json` dan hash-bound oleh manifest. Ia tidak memuat current renewal/final mutable validation state; current execution context berada pada append-only events di manifest. Jika salah satu sidecar hilang/berbeda, archive incomplete dan replay fail closed. Negative tests wajib membuktikan tampering scalar, spec field, column summary, owner-corrected count, dan staging count terdeteksi; bukan hanya row ordering.

### R3-04. Fencing/writer-stop protocol exact

Fencing teknis memakai sidecar persistent terpisah, misalnya `<artifact-root>/em6-write-fence.sqlite`, plus workspace `session_meta`. Sidecar mempunyai single-row `fence_state` dan append-only `fence_events`:

```text
fence_state(fence_format_version, fence_epoch INTEGER monotonic, owner_run_token_hash,
            data_binding_hash, state, acquired_at, last_verified_at, release_epoch)
fence_events(event_seq, fence_epoch, event, owner_run_token_hash, data_binding_hash,
             reason, actor/process diagnostic, created_at)
```

Protokol mengikat:

1. preflight acquire durable main DB lock dan exclusive workspace lock, lalu acquire fence dalam satu transaksi sidecar `BEGIN IMMEDIATE`: jika state bukan free/compatible, abort; increment `fence_epoch`, tulis owner token hash/data binding/state `acquired`. Sidecar missing/corrupt pada run baru boleh diinisialisasi hanya bila belum ada workspace/archive/data-binding state untuk run itu; sidecar missing/corrupt sementara workspace/archive/binding events sudah ada adalah quarantine mandatory, bukan reset silent;
2. token owner random per run disimpan di workspace, tetapi hanya hash/token fingerprint yang ditulis ke fence/events; token tidak masuk report/digest;
3. setiap batch checkpoint, resume, renewal, pre-final validation, dan immediately sebelum `BEGIN IMMEDIATE` memverifikasi epoch/token masih sama; renewal/final begin menulis event tanpa menghapus history. Kehilangan lock, epoch berubah, token mismatch, atau event foreign adalah quarantine;
4. release normal menulis `release_epoch` dan state free hanya setelah terminal success/failure/quarantine decision; crash tidak menulis release. Resume mengambil fence kembali dengan epoch increment dan event `resume_acquire`;
5. fence mendeteksi EM6/process-lock actors yang memakai protocol. Ia **tidak** dapat membuktikan negative fact tentang writer aplikasi/host yang tidak memakai protocol. Karena itu operational writer-stop tetap correctness boundary non-cryptographic: seluruh writer aplikasi harus dihentikan sebelum preflight dan tetap berhenti melalui crash gap/resume/final commit. Bukti acceptable untuk gap adalah writer inventory/deployment-controller serial evidence yang menunjukkan tidak ada writer aktif/berwenang dari pre-stop sampai resume acquire, ditambah data binding byte-equal dan fence/lock continuity. Jika evidence itu tidak tersedia, quarantine mandatory;
6. validation token dan cheap equality checks di final transaction adalah consistency checks terhadap bukti pre-final, bukan freshness proof cryptographic. Dokumen/operator tidak boleh menyebut mereka sebagai bukti tidak ada writer noncompliant.

### R3-05. Final transaction cost classification dan owner threshold

Istilah “cheap” berarti **tidak ada full scan/validation ulang yang dapat dipindahkan ke pre-final**, bukan constant-time. Klasifikasi mengikat:

| langkah final transaction | cost class | kontrak |
|---|---|---|
| cheap marker/token/binding/manifest equality | constant dalam jumlah kolom/binding fixed | wajib sebelum mutation |
| artifact consumption + audit marker | constant/small artifact metadata | rollback bersama migration |
| DDL EM6 | constant terhadap row count, linear terhadap jumlah object schema fixed | tidak boleh scan evidence |
| mutable conversion writeback | linear terhadap rows yang memang dimutasi | SQL set-based/keyset batched; tidak ada JS materialization |
| staging insert | linear terhadap staging rows | `INSERT ... SELECT`/batched SQL indexed |
| staging coverage/FK validation | linear terhadap rows terkait | hanya commit-time correctness check yang tidak dapat dibuktikan sebelum write; query plan wajib indexed |
| report/column/metadata summary writes | constant dalam 14 kolom fixed | memakai archive replay/manifest values |

Gate measurable lane: harness wajib melaporkan final write-lock duration, per-table mutation/insert time, coverage/FK time, WAL bytes, checkpoint time, rollback time, commit-to-response gap, dan window slack pada 100k/250k/500k/1M. Tidak ada angka production yang boleh dianggap accepted hanya karena test pass. Owner harus meratifikasi threshold production setelah measurement 1M dan production-copy rehearsal; sebelum ratifikasi itu, lane hanya boleh menyatakan measurement complete, bukan operasional feasible. Regression static tetap melarang full semantic scan dalam final write transaction.

### R3-06. Query/index memory contract

Query shape final/staging harus dirancang agar native temporary memory bounded meskipun disk/IO linear. Kontrak minimum:

1. `conversion_evidence` memiliki covering writeback index per conversion column: `(column_ordinal, row_kind, row_key)` yang mencakup typed row id, outcome, exact units/output string/hash, dan presence bits yang dibutuhkan writeback;
2. logical evidence iterator memakai `conversion_evidence` sebagai `WITHOUT ROWID` clustered primary key `(column_ordinal, table_row_ordinal)` yang covering seluruh emission fields;
3. `group_projection` disimpan sebagai empat logical projection tables exact sesuai §3.3. Typed row key primary key masing-masing adalah unique lookup index final/cross dan row projection memuat covering fields join/validation. Payment fraud evidence memakai source index/ordering `allocation_id`; sale/payment cross lookup memakai projection key, bukan scan nested loop;
4. final mutation untuk satu conversion column harus berbentuk keyset/update join yang memakai index di atas. Expected plan: outer scan source atau workspace dalam index order dan inner lookup unique index; tidak ada per-row full scan dan tidak ada `USE TEMP B-TREE` untuk join/order utama;
5. staging `INSERT ... SELECT` join source rows ke projection memakai source primary-key order atau projection row-key order plus unique lookup pasangan. `ORDER BY` besar yang membutuhkan transient B-tree dilarang kecuali terbukti temp-store file bounded dan menjadi measurement exception owner-approved;
6. static tests dan `EXPLAIN QUERY PLAN` golden tests wajib gagal bila plan berubah menjadi scan per-row tanpa index, temp B-tree join utama, atau query shape yang membaca `.all()`/materializes rows. SQLite `temp_store=FILE`, `mmap_size=0`, cache capped, dan native/temp byte metrics dicatat.

### R3-07. Canonical inventory/binding versioning exact

Semua small objects inventory/spec/binding memakai algorithm label `em6-canonical-json-small/v1`: key object disortir dengan comparator UTF-16 JavaScript; undefined object properties dihilangkan; array order stabil dan tidak boleh hole/undefined element; bigint ditulis JSON string decimal; number finite shortest-round-trip `JSON.stringify`; string escaping exact `JSON.stringify`; hard cap canonical bytes 1 MiB. SHA-256 dihitung atas UTF-8 canonical bytes object yang memuat root `algorithm`/`formatVersion` sendiri. Label binding exact:

- `em6-input-inventory/v1`;
- `em6-conversion-spec/v1`;
- `em6-data-binding/v1`;
- `em6-execution-binding/v1`;
- `em6-execution-contract/v1`;
- `em6-execution-binding-event/v1`;
- `em6-relocation-event/v1`.

Inventory v1 wajib memuat runtime/environment policy: Node.js version, V8 version, SQLite library version yang dilaporkan driver, driver/package version bila tersedia, SQLite compile/collation capabilities yang dipakai ordering, platform/libc diagnostic, zlib version untuk gzip diagnostics, conversion engine source version/build provenance, schema/app versions, semantic snapshot/fraud/input artifact digests, dan algorithm labels. Runtime version bukan volatile timestamp/path; ia adalah input binding. Resume lintas runtime/SQLite version yang berbeda fail closed dan memerlukan workspace baru/owner decision.

Unknown input fail-closed: inventory builder memakai allowlist schema explicit; implementation yang menambah artifact, pragma, collation, conversion override, atau runtime dependency yang dapat memengaruhi output harus menambah field schema/test sebelum boleh mempengaruhi migration. Extension additive tidak boleh diam-diam masuk v1. `em6-input-inventory/v2` memerlukan owner-approved versioning document, compatibility matrix, dan golden vectors; reader yang melihat unknown version/field wajib fail closed. Archive wajib menyimpan `input-inventory.json` dan `conversion-spec.json` canonical sebagai sidecars inspectable; manifest hanya menyimpan hash tidak cukup.

### R3-08. WS-01 coupling decision

Keputusan program r3: **WS-01 harus diamendemen menjadi streaming/count/hash/accessor contract sebelum WS-02 implementation**. Ukuran artifact 1 MiB adalah budget input artifact, tetapi tidak dijadikan lisensi untuk materialisasi `ReadonlyMap` total pada path EM6 production-scale. Validator boleh mempertahankan map hanya untuk small-fixture/legacy compatibility yang explicitly bounded oleh test harness; interface produksi yang dipakai WS-02 adalah streaming ingestion callback/accessor yang menulis correction tervalidasi ke workspace per batch dan mengembalikan count, artifact byte hash, validation-rules version, dan lookup/index contract. Lane WS-02 tidak boleh STOP di runtime untuk menegosiasikan ini; precondition sequencing adalah WS-01 contract amendment selesai/terratifikasi terlebih dahulu.

### R3-09. Relocation audit home

Relocation post-commit adalah packaging operation eksternal; immutable DB metadata tidak berubah. Chain-of-custody dicatat di versioned sidecar `relocation-events.jsonl` dalam evidence package root/artifact root, satu canonical JSON object per line dengan `formatVersion:1`, sequence monotonic, old/new logical locator, manifest hash, whole-payload hash, artifact chain, actor/reason/timestamp, dan verification result. Sidecar ikut evidence package/backup. Verification evidence tetap content-hash-only: event bukan trust anchor dan tidak dapat mengesahkan content mismatch. Workspace boleh mirror event diagnostic selama retained, tetapi absence workspace tidak menghilangkan audit sidecar.

### R3-10. Failure evidence states dan retry lifecycle

State machine diperluas dengan `conversion_failed_evidence_sealed`, `cross_failed_evidence_sealed`, `preflight_failed`, dan `owner_correction_use_accounting_failed`. Failure conversion/cross yang sudah menulis archive diagnostic men-transisikan workspace ke state failure sealed terminal untuk run itu. Archive failure adalah diagnostic uncommitted evidence: immutable, tidak boleh ditimpa, ikut evidence package operator bila diminta audit, tetapi tidak menjadi committed DB metadata. Retry setelah owner correction/input change menghasilkan data binding baru dan oleh karena itu workspace/archive baru; tidak ada reuse scan lama. Retry tanpa input change hanya boleh untuk crash/resume sebelum terminal failure, bukan setelah failure semantic sealed. Cleanup failure workspace/archive manual dan harus mempertahankan audit minimum sesuai operator policy.

Amendemen additive post-scan owner-correction use-accounting (WS-01 r1): `owner_correction_use_accounting_failed` adalah terminal failure class tersendiri, bukan `preflight_failed` dan bukan conversion/cross row rejection. Ia terjadi hanya setelah conversion scan selesai bersih tetapi sebelum staging projection/archive writing, ketika `assertAllUsed()` menemukan satu atau lebih owner-correction tervalidasi yang tidak dipakai scan. Karena tidak ada row conversion/cross rejection, tidak ada canonical migration failure report dan `reportHash` adalah `null`; implementation dilarang mensintesis row evidence palsu hanya untuk mendapatkan digest. Archive diagnostic conversion/cross juga tidak ditulis/diseal untuk failure ini, sehingga archive descriptor pada error summary adalah `null`. Evidence forensic tetap berada di workspace terminal (`owner_corrections`, scan checkpoint, dan table diagnostic use-accounting) plus small canonical diagnostic hash. Bila crash terjadi sebelum terminal state ditulis, resume mengulang `assertAllUsed()` deterministic; bila terminal state sudah ditulis, invocation dengan input sama mengembalikan shaped failure yang sama dan tidak melanjutkan scan/archive. Retry memerlukan artifact/input berubah sehingga data binding dan workspace baru. Runtime public tidak boleh membiarkan raw `correction_unused` exception keluar; ia wajib dibungkus dalam error envelope `owner_correction_use_accounting_failed` yang exact.

### R3-11. Canonical byte proof untuk JSONL

Archive replay/accessor wajib mem-parse setiap JSONL row dan me-re-emit row itu melalui schema-specific canonical emitter v1, lalu membandingkan `emitCanonicalRow(row) + "\n"` byte-per-byte dengan raw line asli termasuk newline. Valid JSON yang semantically parse-equivalent tetapi berbeda whitespace/key order/number spelling adalah corruption format dan fail closed. Artifact byte chain dan whole-payload hash selalu memakai raw stored bytes; logical report digest memakai canonical re-emission. Karena raw line harus byte-equal canonical emission, pada archive valid keduanya mengacu byte sequence yang sama; pada archive invalid tidak ada digest success yang boleh dihasilkan.

### R3-12. Zero rows/zero chunks contract

Zero total rows adalah archive valid secara format bila seluruh input conversion/cross memang kosong. Dalam kasus itu tidak ada chunk file, `chunkCount=0`, `chunkDescriptors=[]`, conversion/cross/total row count nol, logical chain dan artifact chain sama dengan `chain0` domain masing-masing, dan whole-payload hash adalah SHA-256 atas domain payload tanpa row bytes. Report digest tetap dihitung normal atas arrays kosong. Per-column/cross range kosong diserialkan dengan `rowCount:0` dan tanpa properties `firstSeq`/`lastSeq`; range non-kosong wajib memiliki keduanya sebagai integer zero-based. Chunk pertama bila ada bernama `chunk-000000.jsonl.gz` dan first sequence chunk pertama adalah `0`. Semantic preflight masih boleh menolak database kosong sebagai input production tidak sah, tetapi itu keputusan input validation terpisah dari format archive. Golden test zero-row/zero-chunk wajib ada.

### R3-13. Runtime API contract exact

Transport runtime adalah JSON-compatible small object versioned `exact-money-em6-run-result/v1`. Section 6.4 di bawah berisi interface TypeScript exact yang mengikat. Descriptor serialization memakai camelCase field names exact, tidak ada optional ambiguity untuk `archive` (selalu present sebagai object atau `null`), dan unknown `resultFormatVersion`/descriptor format/algorithm fail closed. Compatibility tests wajib mencakup serialized JSON, bukan hanya compile type.

### R3-14. EM7 archive validation boundary

EM7 wajib menjalankan **structural committed-evidence gate** sebelum dual-write ketika metadata streaming ada: baca immutable metadata, verifikasi algorithm/format/count/binding/manifest hash, buka manifest, verifikasi sidecars hash, chunk presence, compressed byte counts/hashes, logical/artifact chain final, dan whole-payload hash. EM7 tidak wajib me-replay seluruh rows menjadi report digest karena gate itu sudah dilakukan EM6 pre-commit dan full committed verification adalah tugas verifier/backup audit; namun EM7 tidak boleh melanjutkan bila archive/sidecar/chunk missing atau structurally corrupt.

Decision table mengikat:

| observed EM6 evidence state | EM7 behavior |
|---|---|
| metadata streaming present + archive/sidecars/chunks structurally valid + report hash valid | lanjut sesuai EM7 normal |
| metadata streaming present + archive/sidecar/chunk missing/corrupt/chain mismatch | fail closed; tidak dual-write |
| metadata streaming absent + layout legacy valid + report hash valid | lanjut melalui legacy compatibility path existing, dengan scope legacy yang sama |
| metadata unknown/corrupt/algorithm unknown | fail closed; tidak silent fallback |
| metadata absent tetapi schema/result mengklaim streaming/chunked | fail closed sebagai inconsistent state |

### R3-15. Canonical baseline authority

Pinned JSON artifact `ops/em6-canonical-characterization/em6-small-fixture-digest-baseline.json` adalah satu-satunya authority machine-readable untuk scalar baseline. Prose characterization harus cocok dengannya: success fixture `schemaVersionBefore=25`, `schemaVersionAfter=901`; conversion failure `25/25`. Lane implementation wajib menambahkan static consistency test yang membaca pinned artifact dan membandingkan scalar prose/table expectation atau, bila prose table dihapus/diperkecil, tetap membandingkan golden implementation langsung terhadap artifact. Tidak boleh ada dua authority berbeda.

## 1. Evidence masalah di HEAD

`docs/reviews/migration-scaling-curve-2026-12.md` membuktikan:

- 100k dan 250k sales gagal deterministic dengan `RangeError: Invalid string length`;
- 500k sales fatal heap OOM/exit 134;
- produksi sekitar 2,9 juta sales, sehingga chain monolitik tidak punya completion finite;
- evidence-only lower bound pada 2,9M tetap sekitar 81–84 menit melawan window efektif 58 menit, sehingga perbaikan memory EM6 tidak dengan sendirinya membuat monolithic window feasible.

Root cause konkret di HEAD:

1. `scanColumn` membaca seluruh row satu kolom dengan `statement.all()`, menyimpan seluruh `WorkRow[]`, lalu `scanAllColumns` mengulanginya untuk semua conversion columns (`src/db/exact-money-conversion.ts`, terutama sekitar lines 371–419).
2. `scanAllColumns(db)` dipanggil sekali oleh EM6, lalu `indexWork(columns)` membuat `Map` seluruh conversion rows (`src/db/exact-money-em6-migration.ts` lines 65–69 dan sekitar line 439/453).
3. Success report menyimpan row evidence dua kali: di `columns[*].report.rows` dan di top-level `rows: columns.flatMap(...)` sekitar line 477. Failure report memakai pola sama sekitar lines 398–412.
4. `finishReport` memanggil `sha256Canonical(input)`. Implementasi canonical di `src/db/exact-money-conversion.ts` lines 112–130 membangun satu string monolitik recursive sebelum memanggil SHA-256. Inilah penyebab langsung `Invalid string length`.
5. Staging helpers memakai `selectRows(...).all()` untuk movement/sale/payment/cash; payment juga membangun `Map` seluruh `fraud_sale_payment_evidence`.
6. `insertReportEvidence` membaca `report.rows.length` dan menghitung `sourceHash` dari `column.rows` yang sudah materialized, sehingga interface report secara struktural memaksa evidence berada di heap.
7. `validateEm6SemanticEvidence` di `src/db/backup-lane-schema.ts` juga memakai `scanAllColumns`, `flatMap`, dan `sha256Canonical` monolitik.
8. Semua validation/scan/DDL/staging/hash/insert berjalan dalam callback migration `applyMigrations`; artifact consumption memang harus tetap atomic dengan transaksi final, tetapi long-running scan tidak harus berada di sana.

Precedent streaming yang sudah benar ada pada semantic snapshot formatVersion 2 dan evidence export streaming (`docs/decisions/0025-exact-money-semantic-snapshot-streaming.md`, `docs/decisions/0026-exact-money-evidence-export-streaming.md`). Digest itu **berbeda** dari digest report EM6; pola iterator/hash-chain boleh dipakai sebagai precedent engineering, tetapi payload/algoritma tidak boleh dicampur.

## 2. Streaming canonical hash

### 2.1 Algoritma dan compatibility

Nama algoritma: `em6-legacy-canonical-json-sha256-v1`.

Untuk logical report object `R` versi implementasi baseline sebelum refactor, digest adalah:

```text
sha256_utf8(stableReportJson(R))
```

Streaming implementation harus mengirim sequence byte yang sama persis ke `hash.update(...)`, tetapi dalam fragment kecil. SHA-256 tidak bergantung pada pembagian fragment; invariantnya adalah concatenation fragment byte-exact.

Baseline berarti implementation HEAD tepat sebelum lane WS-02 mulai. Jika WS-01 lane 11 sudah menambahkan outcome/field owner-correction, bentuk row report tersebut menjadi bagian baseline byte-exact. Lane WS-02 tidak boleh diam-diam memilih subset field lama; golden vector harus diambil dari baseline yang benar-benar diimplementasikan.

### 2.2 Aturan byte canonical yang diwarisi

Aturan ini harus diproteksi differential test terhadap `sha256Canonical` lama pada payload kecil:

1. object keys diurutkan dengan comparator string JavaScript/UTF-16 yang sama seperti `stableReportJson`;
2. property bernilai `undefined` dihilangkan;
3. array menjaga urutan input;
4. `bigint` ditulis sebagai JSON string decimal melalui `value.toString(10)`;
5. number harus finite dan memakai `JSON.stringify` shortest-round-trip;
6. string memakai escaping `JSON.stringify` exact, termasuk Unicode/control characters;
7. null/boolean memakai literal JSON;
8. object rejection cross-evidence sparse: key yang tidak ada memang tidak diserialkan, bukan ditulis `null`.


#### 2.2.1 Sparse/null/presence micro-contract

Canonical v1 membedakan tiga hal yang harus dipertahankan exact:

- **absent/undefined**: property object hilang dari output; absent dan explicit `undefined` tidak dapat dibedakan setelah canonicalization;
- **present-null**: property ada dengan JSON `null`;
- **present-value**: property ada dengan scalar/object/array value.

SQLite `NULL` tidak cukup untuk membedakan absent dari present-null. Karena itu workspace wajib menyimpan tri-state presence (`absent`, `null`, `value`) untuk setiap optional report field, atau menyimpan canonical sparse-object bytes untuk object sparse kecil. Emitter tidak boleh menebak presence dari SQL NULL.

Kontrak shape row yang berlaku:

1. Conversion cleansing row memakai core keys fixed yang selalu present meskipun nilainya `null`: `table`, `column`, `rowId`, `outcome`, `sourceRepresentation`, `sourceValue`, `shortestRoundTripEvidence`, `scaleViolation`, `exactOutput`, `exactOutputHash`, `unconvertibleValue`, `rejectionReason`, `proposedOwnerAction`.
2. Pada baseline pasca-WS-01, outcome `owner_corrected` wajib membawa `ownerCorrectionEvidenceHash` dan `reconstructionEvidenceHash` sebagai present-value lowercase SHA-256 hex. Untuk outcome lain kedua key itu **absent**, bukan `null`. Column report pasca-WS-01 selalu memiliki `ownerCorrectedCount` numeric.
3. Cross rejection rows adalah sparse heterogeneous objects dan tidak masuk `columns[*].rows`. Sale exact-split rejection memakai exact key set `table`, `column`, `rowId`, `outcome`, `sourceValue`, `exactOutput`, `rejectionReason`, `proposedOwnerAction`; payment fraud-conflict rejection memakai key set yang sama pada baseline saat ini. Menambah/menghilangkan key adalah perubahan digest v1 dan memerlukan owner-approved baseline baru.
4. Array menjaga urutan. Explicit `undefined` sebagai array element melempar `report value is not deterministically serializable`, sama seperti baseline. Array hole adalah edge case characterization: primitive canonicalization lama menghasilkan byte invalid-JSON yang byte-defined, tetapi shape report EM6 tidak boleh memuat sparse array. Schema-specific emitter EM6 wajib memvalidasi tidak ada array hole sebelum emission; primitive writer boleh mempertahankan perilaku byte-level lama hanya untuk golden vector primitive, bukan sebagai payload EM6 sah.
5. Failure report conversion/cross exact scalar: `schemaVersionAfter=schemaVersionBefore`, `status='failed_closed'`, `foreignKeyCheckPassed=false`, `stagingCounts={}`. Success exact: `schemaVersionAfter=901`, `status='pass'`, `rejectedRows=0`, `foreignKeyCheckPassed=true`, dan `stagingCounts` projected pre-final yang wajib byte-equal dengan actual final atau transaction abort.
6. Manifest canonicalization menghilangkan hanya root property `manifestHash`; nested property kebetulan bernama sama tetap diserialkan.
7. Golden vectors wajib mencakup `owner_corrected`, `rejected`, `already_exact`, `null_preserved`, absent optional provenance, explicit-null core field, sale cross sparse row, dan payment cross sparse row.

#### 2.2.2 Input inventory contract: `em6-input-inventory/v1`

Sebelum scan, pipeline membangun canonical input inventory dengan format version `em6-input-inventory/v1`. Inventory adalah small canonical object; volatile timestamps/path tidak masuk inventory hash. Inventory minimal memuat:

| input | metode binding exact |
|---|---|
| installation/content identity | `installation_id` plus canonical database content identity yang diturunkan dari semantic snapshot, fraud digest, schema/app/conversion versions; identity ini bukan filesystem path |
| schema/app/conversion engine versions | schema version source, application version, conversion engine source version/commit atau build provenance; unavailable provenance direpresentasikan explicit `null`, bukan absent atau volatile timestamp |
| conversion specs | `conversion_spec_hash` |
| semantic snapshot tables | semantic snapshot formatVersion 2 checksum dan table checksums existing |
| `fraud_sale_payment_evidence` | `fraud_payment_input_digest` terpisah karena table tidak tercakup semantic snapshot |
| owner-correction artifact movement cost | absent/present flag, artifact format version/kind, validation-rules version, byte content hash, dan count setelah ingest bila artifact ada |
| runtime/language engine | Node.js version dan V8 version exact; keduanya required strings |
| SQLite runtime/driver | SQLite library version, driver/package name+version, dan compile options yang memengaruhi collation/ordering; unavailable diagnostic direpresentasikan explicit `null`, bukan absent |
| platform/compression diagnostics | platform/libc diagnostic dan zlib version untuk audit gzip; tidak memakai volatile timestamp/path |
| digest/algorithm labels | report digest, row encoding, chain format, workspace/archive format versions |

`conversion_spec_hash` adalah SHA-256 canonical atas object small `formatVersion:1`, `algorithm:'em6-conversion-spec/v1'`, `laneLocalSchemaVersion`, `sliceId`, dan array specs dalam logical `ALL_COLUMNS` order. Setiap entry memuat `columnOrdinal`, `table`, `column`, `rowIdColumn`, `targetColumn`, `semantic`, `targetScale`, `nullable`, `legacyRepresentation`, raw `mutable` dari spec, `reportMutableEffective`, `writebackMutableEffective`, `existingExactColumn` absent/present+value, serta `ownerCorrectionSemanticsVersion` untuk kolom yang dapat dipengaruhi WS-01. Ini wajib menangkap override cash sessions saat ini: raw spec cash `mutable:true`, tetapi report/writeback effective `mutable:false` karena EM6 sengaja tidak mengisi cash exact columns. Jangan hanya men-hash raw array specs bila orchestration mempunyai override behavioral.

`fraud_payment_input_digest` memakai domain dan row chain exact berikut:

```text
domain = "kasir-sendiri/em6-fraud-payment-input/v1\0"
rows   = SELECT * FROM fraud_sale_payment_evidence ORDER BY allocation_id
digest = checksumExactMoneyRows(domain, rows).checksum
```

`allocation_id` adalah integer primary key sehingga ordering numeric SQLite deterministic. Row encoding adalah `canonicalExactMoneyDatabaseRow` yang sama dengan semantic snapshot: object keys disortir UTF-16, null/number/string exact, dan bigint ditulis `{"bigint":"decimal"}`. Setiap row canonical UTF-8 di-hash SHA-256 raw 32 byte lalu dimasukkan berurutan ke domain hash; tidak ada decimal concatenation ambiguity. Digest result disertai row count, canonical bytes, dan max row bytes sebagai metadata diagnostic, tetapi hanya checksum yang masuk binding.

`em6_input_inventory_hash` adalah SHA-256 canonical inventory object di atas. `em6_data_binding_hash` menghash object small berisi inventory hash, installation/content identity, schema/app/conversion engine versions, dan algorithm labels. Ia tidak berisi execution window timestamps, artifact locator, backup/drill timestamps, atau actor/process name.

### 2.2.3 Canonical small-object algorithm dan archive provenance sidecars

`em6-canonical-json-small/v1` adalah satu-satunya canonicalizer yang boleh dipakai untuk input inventory, conversion-spec object, data binding, execution binding, execution contract, dan relocation event object. Aturan byte sama dengan canonical v1 report untuk JSON types: object keys UTF-16 sorted, undefined object properties omitted, arrays ordered tanpa holes/undefined elements, bigint decimal strings, finite numbers shortest-round-trip `JSON.stringify`, string escaping exact `JSON.stringify`, null/boolean literal. Hard cap canonical object bytes adalah 1 MiB; melewati cap adalah bug desain/input, bukan alasan streaming partial object.

Hash binding small object adalah `sha256_utf8(em6-canonical-json-small/v1(object))` dengan root object memuat `algorithm` dan `formatVersion` exact. Root algorithm labels yang sah adalah `em6-input-inventory/v1`, `em6-conversion-spec/v1`, `em6-data-binding/v1`, `em6-execution-binding/v1`, `em6-execution-contract/v1`, `em6-execution-binding-event/v1`, dan `em6-relocation-event/v1`. Unknown algorithm/version/field fail closed.

Inventory v1 memuat runtime/environment versions sesuai R3-07: Node.js, V8, SQLite library/driver, SQLite compile/collation capabilities yang dipakai, platform/libc diagnostic, zlib version diagnostic, schema/app/conversion-engine provenance, semantic snapshot/fraud/input artifact digests, conversion-spec hash, dan algorithm labels. Field ini bukan volatile timestamp/path. Upgrade runtime/SQLite di tengah run mengubah binding dan membuat resume fail closed.

Archive evidence package wajib memuat small sidecars canonical `input-inventory.json`, `conversion-spec.json`, dan `execution-contract.json` selain chunks/manifest. Manifest menyimpan SHA-256 byte hash sidecars. Hash commitment tanpa object inspectable tidak cukup untuk audit provenance. `conversion-spec.json` adalah object exact yang didefinisikan di §2.2.2, termasuk `laneLocalSchemaVersion`, `sliceId`, raw/effective mutability, owner-correction semantics version, optional `existingExactColumn`, dan logical `columnOrdinal`. Dengan demikian scalar report version/slice dan effective mutable override cash sessions hash-bound, bukan implementation memory.

### 2.3 Ordering invariant deterministic

Logical conversion rows tidak ditentukan oleh urutan physical insert ke workspace. Ordering canonical adalah:

```text
for column in ALL_COLUMNS order:
  for source row in ORDER BY rowIdColumn for that column:
    append cleansing-row-evidence

if failure contains cross evidence:
  append cross-evidence rows in legacy detection order
```

Konsekuensi mengikat:

- urutan kolom adalah urutan `ALL_COLUMNS` (`MUTABLE_COLUMNS` lalu `IMMUTABLE_COLUMNS`) pada baseline;
- row order dalam satu kolom adalah SQL `ORDER BY rowIdColumn` yang sama dengan scan lama, bukan lexical ordering dari `rowKey` string;
- batch size/chunk size/checkpoint cadence/gzip boundaries **bukan** input digest;
- row evidence tetap muncul dua kali dalam logical payload lama: `columns[*].rows` dan top-level `rows`. Duplikasi ini tidak boleh “diperbaiki” pada digest v1;
- cross evidence hanya masuk failure report sesuai behavior lama:
  - jika conversion scan sudah punya rejection, EM6 fail sebelum staging/cross validation, sehingga top-level rows hanya conversion rows;
  - jika conversion scan bersih tetapi sale/payment cross validation menemukan rejection, cross rows ditambahkan setelah seluruh conversion rows dalam detection order sale lalu payment.

### 2.4 Workspace ordering key

Physical scan boleh row-major per table. Agar logical order tetap deterministic, workspace menyimpan:

- `column_ordinal`: ordinal stable dalam `ALL_COLUMNS`;
- `table_row_ordinal`: ordinal zero-based gapless dalam scan table sumber `ORDER BY rowIdColumn`;
- typed row key: `row_id_integer` atau `row_id_text` plus `row_key` canonical string.

Logical iterator membaca `ORDER BY column_ordinal, table_row_ordinal`. Ini ekivalen dengan scan per kolom lama selama setiap conversion column memang dievaluasi untuk setiap row table sumber. Regression test wajib membuktikan integer ids `1,2,10` tetap numeric order dan text sale refs memakai collation SQL yang sama.

Kontrak index/keyset yang mengikat:

- workspace wajib memiliki covering index logical `(column_ordinal, table_row_ordinal)` yang mencakup semua fields emission atau dinyatakan exact sebagai index plus row lookup bounded;
- checkpoint scan per table memakai keyset pada `rowIdColumn` sumber dalam typed order yang sama dengan `ORDER BY rowIdColumn`; `scan_checkpoint` keyed unik per table name dan menyimpan last typed key/ordinal. Ini bukan offset scan dan bukan ordering lexical dari `row_key` string;
- typed key encoding membedakan integer bigint (`row_kind='i'`) dan text (`row_kind='t'`) secara eksplisit; canonical row key string hanya display/audit, bukan ordering authority;
- keyset pagination memakai typed comparison/collation SQL yang sama dengan `ORDER BY rowIdColumn`; integer `1,2,10` tidak boleh menjadi lexical `1,10,2`;
- row id null, duplicate, unsupported type, atau mixed-kind yang tidak punya ordering total eksplisit membuat preflight fail closed walau schema PK saat ini seharusnya mencegahnya;
- regression tests wajib mencakup integer `1,2,10`, text refs numeric-looking, Unicode/case variance, dan rejection null/duplicate.

### 2.5 Canonical stream writer

Implementasi memerlukan modul baru sekelas `src/lib/canonical-json-stream.ts` atau `src/db/exact-money-canonical-stream.ts` dengan dua level API:

1. primitive writer untuk scalar/object kecil yang byte-parity dengan `stableReportJson`;
2. schema-specific emitters untuk report EM6 yang dapat streaming iterable rows tanpa materialisasi array.

Untuk menghindari duplikasi disk yang tidak perlu, high-volume conversion rows **tidak** menyimpan canonical JSON terpisah di workspace. Workspace menyimpan structured typed fields plus presence metadata; emitter schema-specific merekonstruksi canonical bytes satu row pada demand. Parity emitter dibuktikan golden/differential test.

Cross evidence, fraud evidence, owner corrections, dan correction provenance harus diperlakukan unbounded `O(N)` untuk memory design meskipun artifact byte budget 1 MiB tetap divalidasi sebagai input bound. Tidak ada array/map total untuk kategori tersebut di JS heap. Cross evidence ditulis ke workspace dalam transaksi batch yang sama yang memproduksinya dan referensi batch dirilis setelah commit. Owner-correction artifact tidak boleh divalidasi menjadi `ReadonlyMap` total pada path WS-02: parser streaming memasukkan corrections ke table workspace SQLite ber-index per `movementId`, lalu lookup dilakukan per key/batch. Physical exact-presence guard WS-01 juga berlaku cross-surface: owner-correction lookup/writeback hanya sah untuk row null-exact dengan quantity usable; row dengan `unit_cost_minor IS NOT NULL` adalah immutable exact-existing evidence, artifact targetnya terminal invalid `movement_already_exact`, dan scan/staging tidak boleh menimpanya dengan correction walaupun legacy baseline dirty/overscale/conflict menghasilkan `rejected`. Jika implementasi WS-01 final tetap mengekspos hanya `ReadonlyMap` total untuk input yang dapat tumbuh dengan `N`, WS-02 blocked sampai interface itu diamendemen. Sparse cross evidence boleh menyimpan canonical bytes exact per row di workspace karena satu row bounded; yang dilarang adalah akumulasi seluruh rows di heap.

Emission row array menjadi:

```text
write '['
for row in iterateLogicalRows(...):
  if not first: write ','
  emitCanonicalCleansingRow(row.structuredFields)   // satu row bounded
write ']'
```

Archive JSONL menyimpan hasil emission tersebut. Dengan demikian canonical row bytes disimpan sekali dalam compressed archive, bukan diduplikasi sebagai uncompressed text di workspace.

Digest final membutuhkan dua logical pass atas evidence yang sama:

1. pass pertama saat menulis `columns[*].rows`;
2. pass kedua saat menulis top-level `rows`.

Workspace menyimpan evidence sekali; duplikasi hanya terjadi pada stream digest, bukan disk/archive. Hash per kolom (`exactOutputHash`, `sourceHash`) juga dihitung streaming dari iterable entries dengan punctuation array yang sama seperti canonical lama.

Bentuk logical entries hash kolom pada baseline saat ini harus dipertahankan persis:

- `exactOutputHash`: array berisi object `{ rowId, exactOutput, outcome }` untuk setiap row, termasuk row rejected yang `exactOutput`-nya `null`; canonical object-key sorting tetap berlaku;
- `sourceHash` untuk persistence: array berisi tuple `[rowId, sourceValue, sourceRepresentation]` untuk setiap row.

Pada baseline saat ini canonical object-key order yang terlihat adalah:

- report root input (tanpa `checksum`, karena checksum dihitung sebelum properti itu ditambahkan): `columns`, `foreignKeyCheckPassed`, `formatVersion`, `laneLocalSchemaVersion`, `preconditionEvidenceHash`, `rejectedRows`, `rows`, `schemaVersionAfter`, `schemaVersionBefore`, `sliceId`, `stagingCounts`, `status`;
- column report: `alreadyExactCount`, `column`, `convertedCount`, `exactOutputHash`, `mutable`, `nullPreservedCount`, `ownerCorrectedCount`, `rejectedCount`, `rowIdColumn`, `rows`, `scannedCount`, `table`, `targetColumn`; `ownerCorrectedCount` wajib present pada baseline pasca-WS-01;
- cleansing row report: `column`, `exactOutput`, `exactOutputHash`, `outcome`, `ownerCorrectionEvidenceHash`, `proposedOwnerAction`, `reconstructionEvidenceHash`, `rejectionReason`, `rowId`, `scaleViolation`, `shortestRoundTripEvidence`, `sourceRepresentation`, `sourceValue`, `table`, `unconvertibleValue`. Dua provenance keys owner-correction conditional-present hanya untuk outcome `owner_corrected`; untuk outcome lain keys absent sesuai sparse contract, bukan null.

Ordering tersebut adalah contoh derivatif untuk membantu implementer, bukan lisensi hardcode yang mengabaikan WS-01. Golden differential test terhadap baseline implementation tetap authority.

## 3. Arsitektur pipeline dan workspace resumable

### 3.1 Fase 0 — preflight non-consuming, binding, dan renewal

Sebelum scan:

1. acquire durable process lock migration dan exclusive workspace lock. Main database harus dibuka melalui durable open path production (`openDurableKasirDatabase`) atau caller harus membuktikan handle existing lewat `isDurableKasirDatabaseHandle`; workspace memakai lock sidecar exclusive terpisah dengan primitive lock SQLite/owner-token yang sama ketatnya. Selama process hidup keduanya dipertahankan sampai terminal state atau quarantine. Crash melepaskan OS/file handle, tetapi resume hanya boleh melanjutkan setelah lock re-acquire dan logical writer-stop continuity dibuktikan ulang;
2. validasi precondition lengkap dengan `consumeArtifact:false` pada window aktif;
3. hitung `preconditionEvidenceHash` deterministic initial scan-validation yang dibekukan untuk report sesuai R3-01; current precondition hash dikelola terpisah di execution binding/manifest/metadata;
4. recompute/verify semantic snapshot live sesuai validator existing;
5. hitung `fraud_payment_input_digest` streaming sesuai section 2.2.2;
6. bangun `em6-input-inventory/v1`, `conversion_spec_hash`, dan ingest owner-correction artifact bila ada melalui parser streaming ke workspace;
7. validasi setiap `rowIdColumn` conversion non-null, unique, typed integer/text sesuai contract, dan memiliki ordering total untuk keyset pagination;
8. preflight disk free untuk workspace, archive, WAL/rollback final, dan checkpoint;
9. re-check writer inventory di bawah process lock: tidak ada writer lain, writer-stop continuity masih berlaku, dan serial integration evidence konsisten.

Binding dipisah tegas:

- `em6_data_binding_hash` berisi installation/content identity, schema/app/conversion-engine version, semantic snapshot checksum, fraud payment input digest, seluruh input evidence/content digests yang memengaruhi conversion termasuk owner-correction artifact content digest bila ada, conversion-spec hash, input inventory hash, algorithm labels, dan canonical database content identity. Ia **tidak** berisi execution window timestamps, artifact file locator, backup/drill timestamps, actor/process name, atau filesystem path.
- `em6_execution_binding_hash` current berisi `currentPreconditionEvidenceHash`, execution window id/start/end, backup/drill identifiers+timestamps, artifact byte hashes, actor/process/policy version, database file instance diagnostic, dan logical archive/workspace locator diagnostic. Initial execution binding memakai initial precondition hash dengan formula/label sama tetapi disimpan/dibedakan explicit sesuai R3-01. Ia membuktikan konteks eksekusi, bukan identity data.

Workspace key diturunkan deterministic dari `em6_data_binding_hash` plus workspace format version. Workspace resume hanya memerlukan data binding sama. Execution binding boleh berubah hanya melalui renewal protocol berikut:

1. artifact/window baru divalidasi non-consuming di dalam window baru;
2. data binding yang dihitung ulang harus byte-equal dengan binding workspace;
3. logical writer-stop continuity dibuktikan: process lock dapat di-acquire kembali, writer inventory re-check menunjukkan tidak ada writer aktif/berwenang lain selama gap crash/resume, fencing epoch/workspace ownership valid, dan data binding byte-equal. Jika bukti ini tidak ada, lane fail closed ke quarantine;
4. backup/restore drill baru harus merepresentasikan data binding yang sama;
5. owner approval renewal tercatat;
6. workspace menulis `renewal_event` berisi old/new execution binding, artifact hashes, actor, dan reason sebelum melanjutkan checkpoint berikutnya.

Renewal tidak menghapus scan/archive checkpoint. Jika data binding berubah, writer continuity hilang, artifact baru tidak membuktikan writer stop, atau owner approval tidak ada, workspace fail closed/quarantine; operator yang sadar harus memutuskan discard manual. Window expiry saja bukan penghapusan state.

Locator path bukan identity dan tidak masuk data binding. Artifact root/path hanya diagnostic execution binding. Canonical database content identity dipakai agar copy byte-identical untuk rehearsal dapat dievaluasi tanpa mengklaim filesystem path sama; artifact consumption production tetap menulis database file instance sesuai posture existing.

Batas threat model: writer-stop/serial lock tetap operational boundary. Binding dapat mendeteksi net change antara preflight dan final, tetapi tidak dapat membuktikan serangan revert-to-identical-state oleh host attacker yang sangat kuat. Kontrol positif minimum adalah logical writer-stop continuity: process lock dipertahankan selama process hidup, re-acquired pada resume, writer inventory diperiksa ulang pada resume/renewal/pre-final, fencing/ownership diverifikasi, dan run abort/quarantine bila bukti continuity hilang atau writer baru terdeteksi. Crash itu sendiri tidak otomatis membatalkan resume; crash plus data/ownership/writer evidence yang tidak dapat dibuktikan adalah quarantine.

#### 3.1.1 Persistent fencing protocol dan batas freshness proof

Fencing teknis wajib mengikuti R3-04 section 0.1. Implementasi tidak boleh hanya memakai nama “fencing epoch” sebagai flag in-memory. Epoch/token harus persistent di `em6-write-fence.sqlite`, monotonic, dan diverifikasi ulang pada batch checkpoint, resume, renewal, pre-final validation, dan immediately sebelum final transaction. Writer inventory/deployment-controller evidence adalah kontrol operational writer-stop yang tetap non-cryptographic; cheap equality/final token adalah consistency check, bukan freshness proof terhadap writer noncompliant. Jika bukti writer-stop untuk gap crash/resume tidak lengkap, quarantine mandatory.

### 3.2 Fase 1 — scan conversion row-major, evidence column-major

Scan conversion dilakukan sekali per table, bukan sekali per kolom, tetapi tetap merupakan **scan sempit conversion fields**. Ini penting untuk parity failure behavior: implementasi lama tidak membaca/men-hash full source row sebelum conversion scan bersih, sehingga desain baru juga tidak boleh memasukkan pekerjaan staging yang dapat throw/mengubah outcome saat conversion rejection ada.

- table order physical deterministic: `items`, `cash_sessions`, `receivable_reminder_outbox_items`, `movements`, `sale_documents`, `payment_allocations`;
- setiap table dibaca keyset pagination `ORDER BY rowIdColumn`, batch tetap;
- query hanya membaca row id, legacy conversion values, existing exact values yang dibutuhkan conversion specs, dan — khusus table `movements` saat owner-correction artifact present — field deterministic gate `type`, `item_id`, `qty`, `qty_scaled`, `unit_cost`, `unit_cost_minor`, `from_loc`, `to_loc`, `ref_id`, `reversal_of` yang dibutuhkan quantity/sign/shape eligibility WS-01;
- setiap row dievaluasi dengan conversion semantics yang sama untuk semua conversion columns table itu;
- cash sessions tetap memakai override report `mutable:false` seperti EM6 sekarang;
- evidence per conversion column ditulis normalized ke workspace.

Owner-correction ingestion terjadi sebelum conversion scan pertama dan tidak memakai map total. Parser streaming membaca envelope/artifact bytes bounded oleh budget artifact, memvalidasi satu correction pada satu waktu, men-write batch ke `owner_corrections` workspace dalam transaksi yang sama dengan checkpoint ingestion, lalu merilis referensi object. Validator WS-02 tidak mengembalikan `ReadonlyMap` total pada path production-scale; sesuai keputusan R3-08, WS-01 wajib menyediakan streaming/count/hash/accessor contract sebelum WS-02. Validator mengembalikan count, artifact content hash, validation-rules version, dan workspace lookup accessor. Correction unknown/duplicate/wrong-item/tampered/unused/already-exact tetap migration gagal sesuai WS-01. Owner-correction scan lookup juga dibatasi quantity gate WS-01: `qty_scaled IS NULL` adalah keadaan normal pre-migration bila legacy `movements.qty` baseline-convertible; sign/shape memakai effective exact quantity dari existing `qty_scaled` atau exact units conversion legacy, sedangkan quantity baseline `rejected` atau quantity evidence missing/unconvertible/conflicted tidak membuka correction path. Field gate tambahan di atas tetap scan sempit conversion-necessary: field itu tidak masuk source hash sebelum conversion scan bersih dan tidak mengubah parity failure behavior.

Setiap batch menulis dalam satu transaksi workspace:

- evidence rows batch;
- cursor keyset terakhir dan counters;
- checkpoint batch.

Crash di tengah batch berarti batch rollback dan diulang. Crash setelah commit tidak mengulang batch. Batch boundary tidak memengaruhi digest. `group_projection` belum diisi pada fase ini.

### 3.3 Schema workspace konseptual, locking, dan ATTACH lifecycle

Workspace adalah SQLite sidecar migration-only, bukan runtime overlay dan bukan authority. Nama file deterministic dari data binding, misalnya `<database-content-id>.em6-workspace.sqlite` atau logical path ops explicit. Workspace corrupt fail closed dan tidak pernah auto-delete.

Tabel minimal:

1. `session_meta` — workspace format version, data/execution binding hash, input inventory hash, conversion spec hash, algorithm labels, schema/app/installation/version metadata, phase status, owner token, fencing epoch, process lock identity, created/updated time.
2. `scan_checkpoint` — table name unique/keyed, row kind, last typed row id encoding, last `table_row_ordinal`, completed flag, batch count, checkpoint hash. Keyset source scan memakai `rowIdColumn` source table; checkpoint ini hanya cursor recovery, bukan ordering authority logical.
3. `conversion_evidence` — satu row per `(column_ordinal, table_row_ordinal)`:
   - `column_ordinal` sebagai referensi normalized ke conversion spec, bukan duplikasi table/column names di setiap row;
   - row kind, row key typed/canonical;
   - outcome, source representation/value, shortest-round-trip evidence, scale violation;
   - exact units typed integer/null, exact output string/hash;
   - unconvertible value, rejection reason, proposed owner action;
   - presence tri-state untuk optional fields, termasuk owner-correction provenance fields pasca-WS-01.

   Jangan menyimpan `canonical_row_json` untuk high-volume conversion rows; canonical bytes direkonstruksi deterministic oleh emitter. Diagnostic row hash/byte count boleh ada hanya bila fixed-size kecil.
4. `owner_corrections` — correction sequence, canonical movement/item ids, corrected minor units, artifact byte hash, reconstruction evidence hash, validation state, dan small canonical correction row/proof reference. Index unik `movement_id` wajib. Lookup scan memakai index per key/batch, bukan heap map. Schema ingestion/checkpoint exact mengikuti WS-01 streaming contract; post-scan use-accounting failure memakai logical diagnostic table `owner_correction_use_accounting_failure` dari kontrak yang sama. Rows hanya boleh merepresentasikan target null-exact dengan quantity usable yang sudah lolos validation; physical exact-existing evidence bukan domain owner-correction dan tidak boleh dioverwrite scan/staging.
5. `group_projection` disimpan sebagai empat logical tables exact, bukan satu blob polymorphic, dan diisi hanya setelah conversion scan terbukti bersih. Primary key typed row key juga adalah unique lookup index final/cross:
   - `group_movement_projection(movement_id typed PK, qty_exact_units, unit_cost_exact_units, unit_price_exact_units, discount_percent_exact_units, conversion_status, source_row_hash, exact_row_hash)`;
   - `group_sale_projection(sale_ref typed PK, total_exact_units, total_paid_exact_units, change_amount_exact_units, existing_total_tendered_minor, existing_total_financed_minor, existing_change_minor, conversion_status, source_row_hash, exact_row_hash)`;
   - `group_payment_projection(payment_allocation_id typed PK, amount_exact_units, fraud_evidence_amount_minor, fraud_evidence_presence, conversion_status, source_row_hash, exact_row_hash)`;
   - `group_cash_projection(cash_session_id typed PK, opening_float_exact_units, expected_cash_exact_units, counted_cash_exact_units, difference_exact_units, conversion_status, source_row_hash, exact_row_hash)`.
   Nullability/presence mengikuti conversion spec legacy exact. Typed names di atas logical-normative; implementation boleh memakai physical snake_case one-to-one tetapi tidak boleh mengubah key type, uniqueness, atau access-path contract.
6. `cross_evidence` — canonical sparse rejection object bytes, row type enum (`sale_exact_split` atau `payment_fraud_conflict` pada baseline), detection sequence, table/column/row key, phase, presence/schema version.
7. `column_summary` — counters, source hash, exact output hash, owner-corrected count pasca-WS-01, completed digest flags.
8. `archive_state` — chunk count, payload/file hashes, logical/artifact chain digests, manifest hash, sealed flag, chunking constants, reconciliation status.
9. `binding_events` — renewal/relocation/recovery/quarantine events append-only dengan sequence, reason, actor/process, old/new execution binding, dan timestamp.

Index minimum yang mengikat:

```sql
-- conversion_evidence itself is a WITHOUT ROWID table with
-- PRIMARY KEY(column_ordinal, table_row_ordinal); that clustered primary key
-- is the logical emission order and covers all payload fields.
CREATE UNIQUE INDEX conversion_evidence_table_key_idx
  ON conversion_evidence(column_ordinal, row_kind, row_key);
CREATE UNIQUE INDEX owner_corrections_movement_idx
  ON owner_corrections(movement_id);
CREATE UNIQUE INDEX cross_evidence_seq_idx
  ON cross_evidence(cross_seq);
-- Writeback index is covering for final mutation; logical field names are normative even if physical storage names differ one-to-one.
CREATE UNIQUE INDEX conversion_evidence_writeback_idx
  ON conversion_evidence(column_ordinal, row_kind, row_key, outcome, exact_units, presence_bits);
-- Each group_*_projection table uses its typed row key as PRIMARY KEY;
-- that primary key is the required unique lookup index for final/cross joins.
```

`conversion_evidence` wajib menjadi `WITHOUT ROWID` table dengan `PRIMARY KEY(column_ordinal, table_row_ordinal)`; karena scan source memproses row order monotonic per table, insert adalah append monotonic dalam masing-masing column ordinal dengan working set hanya jumlah kolom fixed. Logical iterator memakai clustered primary key range scan yang covering seluruh payload row; tidak ada implementer freedom untuk mengganti ordering/index authority ini tanpa amendemen format workspace. Scan checkpoint per table memakai typed keyset index, bukan offset. Query/index contract final adalah bagian correctness/memory proof sesuai R3-06: tidak ada nested-loop full scan per row, tidak ada temp B-tree join utama yang unbounded, dan `EXPLAIN QUERY PLAN` golden/static tests wajib gagal bila plan menyimpang.

Concurrency dan lifecycle:

- Workspace writer open memerlukan exclusive inter-process workspace lock. Implementation boleh memakai `acquireDatabaseProcessLock` terhadap workspace path atau primitive equivalent yang child-process-tested; lock ini terpisah dari main database durable lock. Owner token dan fencing epoch di `session_meta` harus cocok dengan lock holder; dua invocation dengan binding sama tidak boleh menulis bersamaan. Lock continuity dicek setiap batch/pre-final/resume/renewal. Kehilangan lock → quarantine, bukan retry blind.
- Workspace memakai `PRAGMA journal_mode=WAL`, `synchronous=FULL`, `foreign_keys=ON`, busy timeout bounded, `cache_size` capped explicit, `temp_store=FILE`, dan `mmap_size=0` atau justification measured yang tetap bounded. Checkpoint WAL dilakukan pada cadence batch/chunk dan sebelum seal; policy angka ditulis di session meta/evidence.
- `ATTACH` workspace ke main database dilakukan sebelum `BEGIN IMMEDIATE` final, memakai URI read-only bila didukung. `ATTACH`/`DETACH` bukan bagian transactional rollback SQLite, sehingga lifecycle exact: attach+verify schema/binding dulu, baru begin; commit/rollback selesai; detach di `finally` setelah transaksi berakhir. Attach failure terjadi sebelum final transaction dan tidak meninggalkan consumption marker.
- Workspace journal corruption, schema mismatch, checksum checkpoint mismatch, atau lock/fencing conflict adalah quarantine. Tidak ada repair/destructive cleanup otomatis.

`conversion_evidence` adalah payload evidence lengkap. `group_projection` sengaja redundant kecil untuk membuat final SQL dan cross validation efisien; ia bukan evidence canonical tambahan.

### 3.4 Fase 2 — failure bila conversion rejected

Setelah scan semua table selesai, column summaries dihitung streaming. Jika ada conversion rejection:

1. tidak ada cross validation yang dimasukkan ke logical failure report, sesuai behavior lama;
2. failure report digest dihitung streaming dari conversion rows saja;
3. row evidence diarchive chunked, dibaca ulang, dan direplay untuk membuktikan report digest; failure archive adalah diagnostic/uncommitted evidence, bukan immutable committed evidence, tetapi corruption tetap fail closed sebelum error dikembalikan;
4. error yang dilempar adalah error kecil berisi checksum, counts, archive/workspace descriptor, dan accessor streaming untuk rejected rows;
5. precondition artifact **tidak** dikonsumsi karena tidak ada final migration transaction.

Ini menggantikan behavior lama yang melempar object report raksasa, tanpa menghilangkan evidence.

### 3.5 Fase 3 — staging projection dan cross validation bila scan bersih

Hanya jika tidak ada conversion rejection, scan staging dilakukan streaming per business table. Ini adalah pass terpisah dari conversion scan dan membaca full source rows seperti implementasi lama:

1. movement/sale/payment/cash rows dibaca keyset dalam row order yang sama;
2. payment fraud evidence di-join pada `allocation_id` atau dibaca streaming terurut; tidak ada `Map` seluruh evidence;
3. conversion outputs diambil dari workspace berdasarkan row key dan digabung menjadi `group_projection` wide kecil;
4. hitung `conversion_status`, `source_row_hash`, dan `exact_row_hash` dengan logic yang sama seperti staging lama;
5. simpan validation inputs kecil yang dibutuhkan cross checks;
6. evaluasi sale exact split partial/invalid dalam sale row order;
7. evaluasi payment fraud conflict dalam payment row order;
8. tulis projection dan sparse cross evidence dengan checkpoint batch atomic; `cross_seq` stable mengikuti detection order sale lalu payment.

Pemisahan ini menjaga parity: bila conversion scan rejected, full-row staging/hash/cross validation memang tidak pernah berjalan. Bila conversion bersih, pass staging tambahan adalah IO linear bounded-memory yang menggantikan `selectRows(...).all()` lama. Optimasi fusing conversion+staging scan boleh dipertimbangkan setelah lane ini hanya jika dibuktikan tidak mengubah failure behavior dan digest; jangan menjadikannya requirement WS-02.

#### 3.5.1 Post-DDL source row-shape contract

`source_row_hash` staging harus hash atas legacy post-DDL source row shape yang sama dengan HEAD, bukan atas row pra-DDL apa adanya. Ini penting karena EM7 membandingkan hash tersebut memakai key set fixed.

Key set EM7 yang menjadi kontrak:

```text
MOVEMENT_SOURCE_KEYS = id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
SALE_SOURCE_KEYS = ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,customer_id,total_tendered_minor,total_financed_minor,change_minor
PAYMENT_SOURCE_KEYS = id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at
CASH_SOURCE_KEYS = id,location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key,opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor
```

EM6 DDL tidak mengubah source shape `movements`, `sale_documents`, atau `payment_allocations`; key set mereka di atas sudah merepresentasikan kolom yang tersedia sebelum final DDL. Untuk `cash_sessions`, DDL EM6 menambah empat exact columns. Karena staging projection streaming berjalan sebelum DDL, projection wajib mensintesis key berikut dengan value SQL `NULL` sebelum `rowEvidenceHash`:

```text
opening_float_minor = null
expected_cash_minor = null
counted_cash_minor = null
difference_minor = null
```

Absent tidak sama dengan null dalam canonical v1; keempat key harus present-null. Dilarang mengubah EM7 untuk menyesuaikan hash baru tanpa owner-approved digest/evidence-chain decision. Golden test wajib membandingkan `source_row_hash` legacy post-DDL vs streaming pre-DDL untuk cash open, closed, nullable-count blank, dan partial-null variants.

#### 3.5.2 Cross/owner-correction memory invariant

Cross validation sale/payment dapat menghasilkan `O(N)` rows pada adversarial fixture. Karena itu tidak ada `crossEvidenceRejected` array total, fraud evidence `Map` total, owner-correction `ReadonlyMap` total, atau provenance array total di heap. Setiap batch projection/cross validation men-write projection dan sparse cross rows ke workspace dalam transaksi batch yang sama; setelah commit, referensi batch dirilis. `cross_seq` dialokasikan monotonically di workspace sehingga detection order sale lalu payment stabil across resume. Payment fraud evidence diakses melalui join/order streaming ter-index, bukan materialisasi.

Jika cross rejection ada, failure report digest adalah conversion rows + cross rows dalam urutan invariant. Jika bersih, pipeline lanjut ke archive/final.

### 3.6 Fase 4 — archive replay seal, pre-final validation, minimized atomic final transaction, dan recovery state machine

Archive harus sealed dan diverifikasi **sebelum** final transaction. Archive adalah authoritative row-level evidence setelah seal; workspace adalah required pre-commit scratch/recovery state dan post-commit diagnostic cross-check, bukan trust anchor. Urutan seal mengikat:

1. scan/cross validation selesai, column summaries final, dan projected staging counts tervalidasi; canonical immutable `execution-contract.json` ditulis dengan temp-write/fsync/atomic rename sebelum chunks final dimanifestkan;
2. tulis seluruh chunk JSONL gzip dari logical evidence order dengan temp-write/fsync/atomic rename/checkpoint, tetapi jangan tulis manifest final dulu;
3. **archive replay gate wajib**: baca ulang seluruh chunks dari disk secara streaming, decompress gzip, parse setiap JSONL line, validasi row schema/type enum, sequence continuity, per-column ranges/counts, chunk boundaries, dan total counts;
4. selama replay yang sama, recompute report digest v1 memakai scalar/spec/staging equation R3-03 plus duplikasi logical rows persis seperti digest report: pass `columns[*].rows` berdasarkan per-column ranges dan pass top-level `rows` berdasarkan conversion+cross sequence. Digest hasil replay archive adalah report checksum authority;
5. workspace-derived checksum boleh dihitung sebagai diagnostic cross-check, tetapi mismatch apa pun fail closed/quarantine. Workspace tidak boleh menjadi authority yang mengesahkan archive;
6. tulis manifest final berisi report checksum hasil archive replay, logical/artifact chain digests, counts, binding, chunk descriptors, dan chunking constants;
7. verifikasi manifest small artifact, root hash, binding, algorithm labels, dan consistency terhadap chunk descriptors. Bila file sealed berubah setelah itu, reconciliation byte-for-byte wajib fail closed;
8. baru lakukan pre-final validation dan `applyMigrations`.

#### 3.6.0 Renewal setelah manifest seal

Chunk final yang sudah verified tidak boleh ditulis ulang pada renewal execution evidence. Namun manifest adalah small artifact yang boleh direvisi **hanya sebelum final transaction dimulai** melalui controlled renewal re-seal:

1. renewal protocol section 3.1 pass dan `renewal_event` ditulis di workspace;
2. semua chunk existing diverifikasi ulang terhadap hash/sequence/count/chains; row payload tidak berubah, sehingga archive replay digest tidak boleh berubah;
3. manifest baru dibentuk dengan `em6_data_binding_hash` yang sama, `currentExecutionBindingHash`/`currentPreconditionEvidenceHash`/window/backup/drill identifiers yang baru, initial execution/precondition binding tetap, dan `executionBindingEvents` append-only berisi event renewal; chunks dan immutable `execution-contract.json` tidak ditulis ulang;
4. `manifestHash` canonical baru dihitung dan file manifest diganti lewat temp-write/fsync/atomic rename; workspace `archive_state` menyimpan manifest revision dan hash baru dalam transaksi checkpoint yang sama;
5. bila salah satu verification/rename/checkpoint gagal, state menjadi quarantine atau recovery verify-then-adopt sesuai section 4.1.2; tidak ada mixed silent state.

Setelah final transaction dimulai, manifest dan execution binding menjadi immutable untuk migration itu. `manifest_hash` yang disimpan di DB adalah nilai `manifestHash` canonical final/current pada saat final commit. Renewal tidak mengubah report checksum karena report memakai initial scan-validation precondition hash sesuai R3-01; renewal juga tidak mengubah logical row chain, artifact byte chain, whole-payload hash, row counts, atau chunk descriptors.

Full semantic/fraud/content validation terakhir dilakukan **pre-final sebelum `BEGIN IMMEDIATE`**, setelah archive seal, sedekat mungkin dengan final transaction, dan di bawah writer-stop/process-lock continuity. Validation ini boleh memakai scan live/full yang mahal karena berada di luar write transaction. Hasilnya disimpan sebagai small validation token in-memory/session-scoped berisi data binding hash, initial/current precondition evidence hash, initial/current execution binding hash, input inventory hash, validation timestamp, dan fencing epoch. Token tidak portable antar-proses; resume harus mengulang pre-final validation.

Di dalam `applyMigrations` final transaction hanya ada consumption dan consistency/state checks; full scan tidak boleh berada dalam write transaction:

1. verify cheap markers: `user_version` masih source version, workspace state `archive_sealed_pre_final`, validation token/fencing epoch cocok, `em6_data_binding_hash` byte-equal, report initial `preconditionEvidenceHash` byte-equal dengan manifest initial, current precondition artifact hash byte-equal dengan manifest current, current execution binding byte-equal dengan pre-final token, artifact references byte-equal, dan tidak ada consumption marker sebelumnya;
2. consume precondition artifact dengan audit marker yang memuat artifact hashes, `currentPreconditionEvidenceHash`, dan `currentExecutionBindingHash` sehingga consumption rollback bersama migration rollback;
3. attach/verify workspace sudah dilakukan sebelum transaction sesuai lifecycle section 3.3;
4. jalankan DDL EM6;
5. apply mutable conversions dengan SQL set-based atau batched iterator yang membaca typed outputs workspace;
6. insert staging rows dengan `INSERT ... SELECT` yang meng-join source rows ke `group_projection`; JavaScript tidak mematerialisasi rows;
7. jalankan staging coverage dan foreign-key validation yang sama;
8. insert report summary, column summaries, dan evidence metadata memakai counts/hashes hasil archive replay/manifest;
9. commit.

Jika owner menolak pemisahan freshness ini, desain/implementation harus berhenti dan merevisi klaim scaling secara eksplisit; tidak boleh diam-diam menaruh full semantic scan dalam final write transaction.

#### 3.6.0a Final transaction cost contract

“Cheap” dalam dokumen ini berarti minimized write transaction sesuai klasifikasi R3-05, bukan constant-time. Full semantic/fraud/content scan tidak boleh berada dalam final transaction. Mutable conversion, staging insert, coverage/FK validation tetap linear terhadap rows yang memang ditulis/divalidasi dan harus memakai query/index contract R3-06. Measurement length/lock/WAL wajib dilaporkan; threshold operasional production tetap owner-ratified setelah 1M/production-copy rehearsal.

#### 3.6.1 Crash/recovery state machine

State legal minimum di workspace: `initialized`, `scanning`, `conversion_evaluated`, `staging_projection`, `archive_writing`, `archive_sealed_pre_final`, `conversion_failed_evidence_sealed`, `cross_failed_evidence_sealed`, `owner_correction_use_accounting_failed`, `preflight_failed`, `final_committed`, `quarantined`. `final_committed`, failure evidence sealed states, `owner_correction_use_accounting_failed`, dan `quarantined` terminal. Transisi dicatat atomically bersama batch/checkpoint yang menyebabkannya. Transisi use-accounting yang legal adalah `conversion_evaluated -> owner_correction_use_accounting_failed`; transisi itu terjadi sebelum `staging_projection` dan sebelum archive writing.

Resume selalu dimulai dengan **recovery reconcile sebelum precondition artifact validation**:

1. baca `PRAGMA user_version` main database;
2. baca immutable report row `slice_id='em6'`, immutable streaming metadata, manifest/sidecars/chunk seal, artifact consumption audit marker, workspace binding/state/fencing bila ada, dan filesystem archive state;
3. verifikasi logical/artifact chain, sidecar hashes, binding, dan consumption marker sesuai state yang diklaim;
4. baru pilih mode resume.

Post-commit trust chain mengikuti R3-02. Setelah `final_committed`, data binding **tidak** direcompute live dari database yang sudah dimigrasi. Equality yang diperiksa adalah immutable DB metadata ↔ manifest ↔ chunks ↔ consumption marker. Workspace bukan trust anchor pada cabang ini.

Decision table mengikat:

| observed state | action |
|---|---|
| `user_version=901`, immutable report+metadata valid, archive manifest/sidecars/chains valid, consumption marker valid, initial/current binding hashes konsisten | masuk `final_committed`; jangan consume ulang artifact, jangan scan ulang, jangan DDL ulang; baca committed report/metadata dan kembalikan small success descriptor yang sama seperti response sukses. Workspace boleh absent atau hanya diagnostic |
| `user_version=901` tetapi report/metadata/archive/sidecar/consumption/binding incomplete atau mismatch | fail closed ke `quarantined` dengan reason exact; tidak ada retry/destructive cleanup/live recompute substitute |
| `user_version=901`, immutable DB+archive complete tetapi workspace absent | tetap `final_committed`; catat diagnostic workspace-missing, jangan quarantine hanya karena scratch hilang |
| `user_version<901`, tidak ada consumption marker, workspace `archive_sealed_pre_final` valid | lakukan pre-final validation ulang lalu resume final transaction memakai archive sealed |
| `user_version<901`, ada consumption marker | state impossible/corrupt karena consumption seharusnya rollback bersama transaction; quarantine |
| `user_version<901`, state scan/projection/archive lebih awal valid | resume dari checkpoint terakhir sesuai state; batch yang tidak committed diulang |
| `user_version<901`, workspace absent/corrupt atau binding mismatch sebelum commit | fail closed; operator harus memutuskan quarantine/discard manual |
| terminal `conversion_failed_evidence_sealed`/`cross_failed_evidence_sealed`/`owner_correction_use_accounting_failed` | tidak resume sebagai migration success; evidence diagnostic yang ada immutable/retained, retry memerlukan input/data binding baru dan workspace baru sesuai R3-10 |

Crash sebelum/di dalam final transaction: SQLite rollback membuat artifact consumption ikut rollback; resume mengulang final transaction setelah pre-final validation ulang. Crash setelah commit tetapi sebelum response/operator output masuk cabang `final_committed` di atas. Fault-injection test wajib mencakup kedua kasus tersebut secara terpisah, termasuk kasus workspace intentionally removed after committed evidence package complete.

### 3.7 Model disk production yang harus dipreflight

Dari rasio fixture 100k yang dipakai cutoff analysis (`1,73895 movements/sale`, `1 payment allocation/sale`, `1 sale document/sale`), conversion evidence rows per sale kira-kira:

```text
4 × movements/sale + 3 × sale_documents/sale + 1 × payment_allocations/sale
= 4×1,73895 + 3 + 1
= 10,9558 evidence rows/sale
```

Untuk 2,9 juta sales full migration, model itu berarti sekitar **31,8 juta conversion evidence rows** sebelum rows master kecil seperti items/cash/receivable. Ini model envelope, bukan histogram production. Jika canonical row rata-rata 300–800 byte, uncompressed canonical JSONL berada pada orde **9,5–25,4 GB**; gzip akan lebih kecil tetapi rasio kompresi tidak boleh diasumsikan sebelum diukur. Workspace structured/indexed menambah disk lagi, demikian pula staging final/WAL. Karena itu preflight disk harus memakai measurement rehearsal aktual, bukan angka ini. Desain sengaja tidak menyimpan canonical JSON high-volume rows lagi di workspace untuk menghindari duplikasi uncompressed penuh.

Archive-cutoff 14 hari menurunkan volume ini secara material, tetapi tidak menghapus kebutuhan capacity check; full migration fallback harus tetap feasible secara disk/IO.

## 4. Chunked persistence report dan manifest hash-chaining

### 4.1 Layout artifact

Archive external relatif terhadap artifact root migration:

```text
em6-row-evidence/
  chunk-000000.jsonl.gz
  chunk-000001.jsonl.gz
  ...
  input-inventory.json
  conversion-spec.json
  execution-contract.json
  relocation-events.jsonl   // ada hanya bila relocation pernah terjadi
  manifest.json
```

Setiap JSONL line adalah tepat satu emitted canonical row object plus `\n`. Logical sequence zero-based:

1. semua conversion rows dalam ordering canonical section 2.3;
2. semua cross rows yang memang termasuk logical report, dalam `cross_seq`.

Tidak ada envelope per line karena row object sendiri sudah canonical dan manifest memakai count/boundary. Untuk `jsonl-gzip-chunked-v1`, chunking constants fixed dan bukan operator-selectable: chunk ditutup sebelum row berikutnya bila menambah row itu akan melebihi **100.000 lines** atau **64 MiB uncompressed**, mana yang lebih dulu. Satu row yang sendiri lebih besar dari 64 MiB tetap menjadi satu-chunk row lalu chunk ditutup; ia tidak boleh dipotong karena chunk boundary bukan input digest. Constants ditulis di manifest dan `archive_state`; mengubahnya berarti workspace/archive format baru. Cross row global sequence adalah `conversion_row_count + cross_seq`, dengan `cross_seq` zero-based dalam detection order.

Write order exact: `input-inventory.json` dan `conversion-spec.json` ditulis canonical segera setelah preflight/binding seal karena inputnya immutable; `execution-contract.json` ditulis setelah staging projection/cross validation menghasilkan scalar replay prefinal dan sebelum manifest; chunks ditulis selama archive phase; `manifest.json` selalu terakhir. Setiap chunk/sidecar/manifest ditulis ke temporary file, flush/fsync, rename atomic, lalu checkpoint workspace. Tidak ada overwrite silent; bila immutable sidecar sudah ada, recovery hanya verify byte-equal atau quarantine. Artifact mismatch setelah seal harus fail closed, bukan ditimpa otomatis. Replay/accessor wajib membuktikan setiap uncompressed line byte-equal dengan canonical re-emission schema-specific sesuai R3-11; parse-equivalent JSON noncanonical adalah corruption format. Zero rows/zero chunks mengikuti contract total R3-12, termasuk chain0 dan empty-range serialization exact.

#### 4.1.1 Path/artifact-root portability contract

Archive locator adalah logical relative path dari artifact root dan bukan identity. Artifact root tidak masuk `em6_data_binding_hash`, report checksum, logical row chain, atau manifest content identity. Relative locator wajib dinormalisasi dengan kontrak berikut:

- Unicode NFC;
- forward slash `/` sebagai separator logical;
- tidak ada absolute drive (`C:`), UNC (`\\host`), root `/`, atau komponen `..`;
- tidak ada symlink escape dari artifact root;
- case policy: spelling case dinormalisasi NFC tetapi tidak di-fold; pada filesystem case-insensitive, dua locator yang berbeda hanya case dianggap collision dan ditolak;
- nama file chunk/manifest mengikuti format fixed pada manifest format version.

Database/archive locator yang tersimpan hanya diagnostic execution binding. Relokasi database/archive diperbolehkan melalui command `relocate-evidence`: command membaca manifest/sidecars/chunks dari lokasi baru, verify byte-for-byte content/hash/data binding, lalu menulis canonical event append-only ke `relocation-events.jsonl` versioned sidecar sesuai R3-09. Workspace boleh mirror event diagnostic selama retained, tetapi immutable DB metadata tidak berubah dan event bukan trust anchor. Scan/resume tidak otomatis gagal hanya karena spelling path berubah; sebaliknya content/hash mismatch tetap fail closed. Desain ini explicitly memilih content-hash portability, bukan hard-pin path.

#### 4.1.2 Archive manifest/state reconciliation

Exact definitions berikut mengikat implementasi:

1. Heterogeneous row typing dibedakan oleh schema/sequence ranges dan row type enum, bukan heuristic keys. Conversion rows menempati sequence range per-column canonical; cross rows menempati suffix global sequence `conversion_row_count + cross_seq` yang dinyatakan dalam manifest.
2. Chunk-size/config constants ditulis di manifest dan `archive_state`. Setelah partial archive dimulai, constants tidak boleh berubah dalam workspace yang sama. Perubahan config berarti workspace/archive format baru dan harus quarantine/restart manual, bukan mixed chunks.
3. Crash reconciliation harus membedakan minimal:
   - temp chunk ada tanpa rename final → chunk incomplete dihapus hanya setelah quarantine decision manual atau dibiarkan terkunci; writer tidak menimpa silent;
   - final chunk rename success tetapi checkpoint absent → verify byte-for-byte chunk dan adopt checkpoint hanya jika semua hash/sequence cocok, else quarantine;
   - manifest temp/final rename success tetapi `archive_state` belum sealed → verify manifest+chunks lalu adopt seal checkpoint atau quarantine;
   - sealed files ada tanpa DB metadata → valid pre-final state, bukan corrupt otomatis; final transaction boleh dilanjutkan setelah full verification;
   - DB metadata ada tetapi files hilang/berbeda → quarantine.
4. Tidak ada overwrite silent untuk chunk/manifest final. Recovery hanya `verify-then-adopt` atau `quarantine`.
5. `whole_payload_uncompressed_sha256`, logical chain, artifact chain, counts, byte totals, dan chunk descriptors adalah bagian reconciliation minimum.

### 4.2 Logical row chain dan artifact byte chain

Logical identity dan packaging integrity dipisah. Report checksum tidak boleh bergantung pada compressed bytes.

Untuk setiap chunk:

```text
uncompressed_sha256 = sha256(canonical JSONL bytes sebelum gzip)
compressed_sha256   = sha256(bytes file .jsonl.gz)
```

`logical_row_chain_digest` domain-separated atas uncompressed canonical rows dan sequence boundaries:

```text
logical_chain0 = sha256("kasir-sendiri/em6-logical-row-chain/v1\0")
logical_chainN = sha256(logical_chain(N-1)
                 || raw32(uncompressed_sha256N)
                 || u64be(first_seqN)
                 || u64be(last_seqN)
                 || u64be(row_countN))
```

`artifact_byte_chain_digest` domain-separated terpisah atas compressed artifact bytes:

```text
artifact_chain0 = sha256("kasir-sendiri/em6-artifact-byte-chain/v1\0")
artifact_chainN = sha256(artifact_chain(N-1)
                  || raw32(compressed_sha256N)
                  || u64be(first_seqN)
                  || u64be(last_seqN)
                  || u64be(row_countN)
                  || u64be(compressed_byte_countN))
```

`raw32` adalah digest binary 32 byte, bukan hex string. Setiap chain input juga berarti raw 32-byte digest; hex hanya representasi penyimpanan/tampilan. U64 big-endian menghilangkan ambiguity decimal/concatenation.

`whole_payload_uncompressed_sha256` didefinisikan exact sebagai:

```text
sha256("kasir-sendiri/em6-row-evidence-payload/v1\0"
       || uncompressed_bytes(chunk-000000)
       || uncompressed_bytes(chunk-000001)
       || ... dalam chunk order manifest)
```

Ia disimpan terpisah dari report checksum. Report checksum adalah digest logical report v1 hasil archive replay; whole-payload hash adalah integrity seluruh canonical JSONL rows; logical chain adalah sequence/chunk boundary evidence. Ketiganya tidak interchangeable.

Manifest kecil berisi:

- format/algorithm labels, ordering label, chunking constants, dan SHA-256 sidecar hashes untuk `input-inventory.json`, `conversion-spec.json`, `execution-contract.json`;
- installation/content binding: `em6_data_binding_hash`, input inventory hash, conversion spec hash;
- diagnostic execution binding: initial/current precondition evidence hash, initial/current execution binding hash, initial/current window+backup/drill identifiers, execution binding events append-only, logical archive locator;
- report checksum, report digest algorithm;
- conversion row count, cross row count, total canonical row count;
- per-column counts/hashes dan sequence ranges plus cross row type ranges;
- chunk descriptors, final `logical_row_chain_digest`, final `artifact_byte_chain_digest`, `whole_payload_uncompressed_sha256`;
- total canonical/uncompressed/compressed bytes;
- gzip settings (`mtime=0`, no original filename, fixed compression level).

Canonical manifest menyimpan self-hash pada root property camelCase `manifestHash`; immutable database metadata memakai snake_case `manifest_hash` untuk lowercase hex yang sama. `manifestHash` adalah SHA-256 atas byte canonical manifest dengan hanya root property `manifestHash` dihilangkan; nested property kebetulan bernama sama tetap diserialkan. Canonicalization memakai aturan JSON deterministic yang sama (key sort UTF-16, array order, shortest-round-trip number, string escaping JSON) tetapi ditulis melalui streaming writer dengan hard cap 1 MiB; jangan memakai budget 64 KiB `canonicalJson` approval artifact karena jumlah chunk production dapat melewati budget itu walau manifest tetap jauh lebih kecil daripada payload. Payload row evidence tidak boleh masuk manifest. Gzip compressed-byte reproducibility tidak boleh menjadi identity logical; compressed hash adalah integrity artifact byte yang benar-benar disimpan. Verifier harus dapat menyatakan terpisah: logical rows valid tetapi artifact packaging corrupt/recompressed.

### 4.3 Metadata immutable di database

EM6 DDL harus menambah table metadata terpisah, misalnya `exact_money_migration_report_evidence`, agar database lama yang tidak punya table ini tetap dapat dikenali sebagai legacy layout:

- `slice_id` PK/FK ke `exact_money_migration_reports`;
- `format_version`;
- `report_digest_algorithm`;
- `row_evidence_archive_format` (`jsonl-gzip-chunked-v1`);
- `ordering` (`em6-logical-column-major-v1`);
- conversion/cross/total row counts;
- chunk count;
- `manifest_hash`, `logical_row_chain_digest`, `artifact_byte_chain_digest`, `whole_payload_uncompressed_sha256`;
- `em6_data_binding_hash`, `initial_execution_binding_hash`, `current_execution_binding_hash`, `initial_precondition_evidence_hash`, `current_precondition_evidence_hash`, input inventory/conversion-spec hashes;
- byte totals;
- archive locator logical/relative, dengan catatan path bukan identity;
- timestamp metadata.

Tabel harus dilindungi trigger immutable yang sama seperti report/column evidence. Insert dilakukan dalam transaksi final yang sama.

### 4.4 Mengapa metadata terpisah, bukan kolom baru di report table

Menambah kolom baru pada `exact_money_migration_reports` memang mudah untuk database baru, tetapi database rehearsal/dev yang sudah berada di schema 901 dengan implementation lama tidak akan menjalankan DDL EM6 ulang. Tabel metadata terpisah memberi discriminator bersih:

- table ada + row valid → chunked streaming evidence;
- table tidak ada → legacy monolithic v1 layout;
- table ada tetapi row/algorithm/hash tidak valid → fail closed, bukan fallback silent.

## 5. Memory bound proof dan measurement acceptance

Definisi:

- `N`: total source rows pada table relevant;
- `E`: total conversion evidence rows, linear terhadap `N`;
- `B`: batch size konstan;
- `W`: byte maksimum satu source row;
- `Ctable`: jumlah conversion columns pada table aktif, maksimum 4 dan tidak tumbuh dengan `N`;
- `R`: byte maksimum satu canonical evidence row;
- `Xbatch`: cross evidence plus owner-correction/provenance entries dalam batch aktif saja, bukan total `N`;
- `M`: metadata session/counters/config konstan;
- `S`: SQLite page/cache/mmap/temp memory budget yang dikonfigurasi bounded untuk main+workspace;
- `T`: SQLite native temporary state bounded oleh query/pragma batch, bukan total evidence;
- `G`: gzip/stream buffer konstan;
- `H`: state SHA-256/active iterator konstan atau linear terhadap jumlah kolom tetap (14), bukan `N`.

Live heap/implementation memory target:

```text
O(B × (W + Ctable × R) + R + Xbatch + M + S + T + G + H)
```

`B`, `Ctable`, `M`, `S`, `T`, `G`, dan `H` tidak tumbuh dengan `N`. `Xbatch` juga tidak boleh tumbuh dengan total `N`; ia hanya batch aktif. Disk workspace/archive tetap `O(E × R)` dan memang disengaja.

Invariant komponen:

1. scan hanya menyimpan batch sumber dan batch evidence sebelum commit workspace;
2. tidak ada `WorkRow[]` total, `column.report.rows` total, `outputs[]` total, `Map` seluruh conversion/fraud/owner-correction evidence, array `crossEvidenceRejected` total, atau `flatMap` rows;
3. owner-correction artifact di-ingest streaming ke workspace; sesuai R3-08 validator production-scale tidak mengembalikan `ReadonlyMap` total. Hard bound 1 MiB artifact tetap diverifikasi sebagai input budget, tetapi bukan lisensi heap map pada path WS-02;
4. canonical row ditulis per-row; writer tidak membuat string array total atau string seukuran report;
5. digest dua pass dan archive replay membaca storage streaming, menaikkan IO linear tetapi bukan heap;
6. archive gzip/JSONL memakai stream bounded;
7. final staging insert memakai SQL set-based/iterator; JS tidak menampung row staging total;
8. verifier memakai iterator dan streaming hash yang sama;
9. final transaction dapat menghasilkan WAL/rollback bytes linear di disk, tetapi itu bukan heap JavaScript dan harus dihitung dalam disk preflight.

Negative static invariants yang harus dijaga:

- tidak ada `.all()` pada scan/staging/fraud/owner-correction tak terbatas di path EM6 production-scale;
- tidak ada `sha256Canonical(reportObjectWithRows)` untuk row evidence besar;
- tidak ada `columns.flatMap(...rows...)` di migration/verifier;
- tidak ada `new Map` seukuran conversion/fraud/owner-correction evidence;
- tidak ada array fragment/hash input yang tumbuh dengan `N` di JS heap.

SQLite/native budget explicit: `--max-old-space-size` hanya membatasi V8 heap; ia tidak membatasi RSS native SQLite/zlib. Karena itu implementation harus men-set/mencatat PRAGMA memory posture untuk main+workspace. Baseline desain: `cache_size=-65536` (sekitar 64 MiB per connection), `temp_store=FILE`, `mmap_size=0`, busy timeout bounded, dan tidak ada unbounded temp B-tree in-memory. Deviasi harus ditulis di measurement evidence dengan alasan dan tetap punya numeric cap.

Access-path matrix mengikat:

| operasi | outer stream wajib | inner lookup wajib | larangan plan |
|---|---|---|---|
| mutable conversion writeback per column | source table dalam `rowIdColumn` order/keyset atau evidence range scan satu `column_ordinal` | sisi lain unique primary-key/`conversion_evidence_writeback_idx` lookup | nested loop yang inner-nya full scan/table scan per row |
| movement/sale/payment/cash `INSERT ... SELECT` | source business table dalam row-key order/keyset | corresponding `group_*_projection` typed primary-key lookup | join reorder yang menghasilkan scan projection per source row atau temp B-tree join utama unbounded |
| sale/payment cross validation | projection scan dalam row-key order | fraud/validation fields sudah covering di projection row | evidence `Map` total atau nested source rescans |
| logical archive emission | `conversion_evidence` range scan `(column_ordinal, table_row_ordinal)` | tidak ada join per row untuk emission fields | reorder/hash join yang materializes column rows total |

Query-shape proof tambahan sesuai R3-06: implementation harus mempublish exact SQL untuk mutable conversion writeback, staging projection join, dan `INSERT ... SELECT` per business table. Golden `EXPLAIN QUERY PLAN` tests harus menunjukkan unique-index lookup pada `conversion_evidence`/`group_projection`, bukan scan per-row tanpa index, serta tidak ada temp B-tree untuk join/order utama. SQLite temporary state boleh linear di disk melalui `temp_store=FILE` hanya bila query memang memerlukan sorting/agregasi terbatas yang didokumentasikan; memory native tetap harus berada di bawah ceiling. Plan regression adalah failure correctness/memory, bukan sekadar optimization warning.

Acceptance proof wajib mencakup semua berikut, bukan hanya happy path:

1. 500k dan 1M sales pass dengan `--max-old-space-size=512`.
2. `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, dan `rss` dicatat per phase: preflight/input ingest, conversion scan, staging/cross, archive write, archive replay, pre-final validation, final transaction, verifier.
3. Peak `heapUsed` harus berada di bawah 80% budget heap yang dipakai; peak RSS harus berada di bawah numeric ceiling yang ditulis sebelum run. Ceiling default desain: 1 GiB untuk scan/archive/verifier-only process dan 2 GiB untuk process yang menjalankan final transaction. Bila ceiling dilanggar, lane gagal atau owner harus menyetujui amendment numerik sebelum rerun; tidak boleh retroactive justification.
4. Boundedness scaling check: peak heap/rss pada 1M tidak boleh tumbuh linear terhadap 500k. Indicator objective awal: ratio peak 1M/500k ≤ 1,25 setelah run di environment sama; pelanggaran memicu profiling/root-cause, bukan menaikkan budget diam-diam.
5. Adversarial memory fixtures wajib meliputi: (a) 100% sale exact-split invalid/partial pada fixture cross-only, (b) 100% payment fraud conflicts pada fixture cross-only, (c) owner-correction artifact valid yang memenuhi hampir seluruh byte/count budget WS-01, dan (d) owner-correction input oversize/invalid yang harus fail sebelum scan.
6. Satu row legitimate sangat besar boleh membuat memory bergantung pada `R`; tidak boleh bergantung pada akumulasi `N × R`.

## 6. Backward-compatible evidence verification

### 6.1 Compatibility digest dan EM7

Karena report digest v1 byte-exact, arti `exact_money_migration_reports.report_hash` tidak berubah. EM7 yang membandingkan supplied `em6ReportHash` dengan report row (`src/db/exact-money-em7-migration.ts`) tetap sah. Yang perlu ditambahkan hanya metadata validation fail-closed:

- bila metadata streaming ada, algorithm harus known (`em6-legacy-canonical-json-sha256-v1`) dan manifest/chain/counts konsisten;
- bila metadata tidak ada pada layout legacy, verifier boleh memakai legacy compatibility path hanya bila schema/state memang sesuai;
- algorithm/format unknown ditolak; tidak ada silent fallback.

### 6.2 Tiga mode verifier

`validateEm6SemanticEvidence` harus direkayasa ulang menjadi verifier streaming dengan mode eksplisit:

1. **Committed evidence verification** — membaca immutable DB summary/metadata, manifest, chunks, logical/artifact chains, counts, hash continuity, sequence continuity, schema row types, dan recompute report digest streaming dari archive authoritative tanpa materialisasi. Workspace boleh menjadi diagnostic cross-check bila masih ada, tetapi tidak pernah menjadi substitute authority; absence archive pada committed streaming layout adalah failure.
2. **Semantic recalculation verification** — pada state dual-write yang masih valid, scan ulang source/target secara streaming dengan conversion logic baseline, hitung column hashes/counts/report digest, lalu bandingkan dengan committed evidence.
3. **Legacy layout compatibility** — metadata streaming absent dikenali eksplisit sebagai legacy layout. Verifier boleh semantic-recalculate dari live dual-write state bila state masih valid, atau menolak dengan reason bahwa row-level evidence legacy tidak portable/tersedia. Legacy DB tidak pernah memiliki full embedded row evidence; tidak ada mode yang berpura-pura membacanya. Unknown/corrupt streaming metadata bukan silent fallback ke legacy.

Verifier tidak boleh mempercayai path archive sebagai provenance. Lokasi archive adalah input operator/artifact package; identity berasal dari manifest hash/chain yang hash-locked immutable di DB plus installation/schema/app/window binding.

### 6.3 Integrasi EM7/EM10/backup

- EM7 tetap hash-lock ke `report_hash`; sebelum dual-write ia wajib menjalankan structural committed-evidence gate sesuai R3-14. Descriptor archive adalah metadata reference/versioned evidence contract, bukan artifact single-use dan bukan payload besar; archive missing/corrupt pada streaming layout menggagalkan EM7, sedangkan legacy valid tetap mengikuti compatibility path.
- EM10/migration report archive boleh menyimpan descriptor/hash/count/bytes external row evidence, bukan embedded rows. Ini konsisten dengan ADR 0026 bahwa artifact root kecil adalah commitment, sedangkan backup byte-level tetap evidence utama.
- Protected backup/migration artifact packaging harus memastikan `manifest.json` dan semua chunks ikut tersalin byte-identical. Verification package harus gagal bila chunk hilang meskipun manifest hash cocok.
- Hash chain membuktikan bytes tidak berubah; ia tidak membuktikan conversion semantics benar. Correctness semantik tetap dibuktikan oleh golden vector, differential tests, semantic recalculation, dan rehearsal. Ini selaras dengan temuan adversarial R21 bahwa signature/hash tidak menggantikan kebenaran semantik.

### 6.4 Runtime API compatibility contract

Perubahan return/error shape adalah breaking API internal yang disengaja dan harus di-versioning, bukan ditemukan implementer di tengah refactor. Caller inventory file-level pada HEAD yang wajib diaudit/dimigrasikan adalah:

- direct runtime callers: `src/db/exact-money-production-migration.ts`, `ops/em6-canonical-characterization/em6-small-fixture-harness.ts`, `ops/migration-scaling-curve-2026-12/measure-scaling.ts`, `tests/helpers/exact-money-chain.ts`;
- direct test callers: `tests/exact-money-em6-migration.test.ts`, `tests/exact-money-em7-migration.test.ts`, `tests/exact-money-em8-migration.test.ts`, `tests/exact-money-em9-cutover.test.ts`, `tests/exact-money-em10-runtime.test.ts`, `tests/exact-money-em10-retirement.test.ts`, `tests/exact-money-chain-integration.test.ts`, `tests/exact-money-r11-trust-anchor.test.ts`, `tests/exact-money-operator-entrypoint.test.ts`;
- downstream operator/reporting surfaces: `src/db/exact-money-operator-entrypoint.ts`, backup/package inspection tooling yang membaca migration report archive, serta verifier/evidence helpers di `src/db/backup-lane-schema.ts` yang membaca persisted EM6 rows;
- chain consumers immutable hash-lock: `src/db/exact-money-em7-migration.ts` dan downstream EM8/EM9/EM10 helpers yang membaca `exact_money_migration_reports` (mereka tidak boleh membaca runtime `.rows`, tetapi compatibility test tetap wajib).

Inventory ini bukan lisensi membatasi audit hanya pada file tersebut; implementer wajib menjalankan `rg` compile-time fresh untuk `runExactMoneyEm6Migration`, `ExactMoneyEm6MigrationError`, `report.rows`, dan `insertReportEvidence` sebelum final compatibility signoff.

Type aliases dan interfaces berikut adalah contract exact untuk `exact-money-em6-run-result/v1`:

```ts
type Sha256Hex = string; // lowercase 64-char hex

interface ExactMoneyEm6ColumnSummary {
  readonly table: string;
  readonly column: string;
  readonly rowIdColumn: string;
  readonly targetColumn: string;
  readonly mutable: boolean;
  readonly scannedCount: number;
  readonly alreadyExactCount: number;
  readonly convertedCount: number;
  readonly nullPreservedCount: number;
  readonly rejectedCount: number;
  readonly ownerCorrectedCount: number;
  readonly exactOutputHash: Sha256Hex;
  readonly sourceHash: Sha256Hex;
  readonly firstSeq?: number; // zero-based global sequence; absent untuk empty range
  readonly lastSeq?: number;  // zero-based global sequence; absent untuk empty range
}

interface ExactMoneyEm6EvidenceArchiveDescriptor {
  readonly descriptorFormatVersion: 1;
  readonly archiveFormat: 'jsonl-gzip-chunked-v1';
  readonly ordering: 'em6-logical-column-major-v1';
  readonly logicalLocator: string;
  readonly manifestHash: Sha256Hex;
  readonly inputInventoryHash: Sha256Hex;
  readonly conversionSpecHash: Sha256Hex;
  readonly executionContractHash: Sha256Hex;
  readonly logicalRowChainDigest: Sha256Hex;
  readonly artifactByteChainDigest: Sha256Hex;
  readonly wholePayloadUncompressedSha256: Sha256Hex;
  readonly conversionRowCount: number;
  readonly crossRowCount: number;
  readonly totalRowCount: number;
  readonly chunkCount: number;
  readonly uncompressedByteCount: number;
  readonly compressedByteCount: number;
}

interface ExactMoneyEm6WorkspaceDiagnosticDescriptor {
  readonly descriptorFormatVersion: 1;
  readonly logicalLocator: string;
  readonly workspaceFormatVersion: 1;
  readonly state: 'initialized' | 'scanning' | 'conversion_evaluated' | 'staging_projection' |
    'archive_writing' | 'archive_sealed_pre_final' | 'conversion_failed_evidence_sealed' |
    'cross_failed_evidence_sealed' | 'owner_correction_use_accounting_failed' |
    'preflight_failed' | 'final_committed' | 'quarantined';
  readonly fencingEpoch: number;
  readonly retainedUntilEvidencePackageVerified: boolean;
}

interface ExactMoneyEm6StagingCountPair {
  readonly sourceRows: number;
  readonly stagingRows: number;
}

interface ExactMoneyEm6StagingCounts {
  readonly movements: ExactMoneyEm6StagingCountPair;
  readonly sale_documents: ExactMoneyEm6StagingCountPair;
  readonly payment_allocations: ExactMoneyEm6StagingCountPair;
  readonly cash_sessions: ExactMoneyEm6StagingCountPair;
}

type ExactMoneyEm6EmptyStagingCounts = { readonly [key: string]: never }; // serialized exact `{}` pada failure report
type ExactMoneyEm6StagingCountsResult = ExactMoneyEm6StagingCounts | ExactMoneyEm6EmptyStagingCounts;

interface ExactMoneyEm6RunResult {
  readonly resultFormatVersion: 1;
  readonly status: 'pass' | 'failed_closed';
  readonly recoveryState: 'new' | 'resumed' | 'final_committed';
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly reportHash: Sha256Hex;
  readonly preconditionEvidenceHash: Sha256Hex; // initial scan-validation hash, R3-01
  readonly initialPreconditionEvidenceHash: Sha256Hex;
  readonly currentPreconditionEvidenceHash: Sha256Hex;
  readonly dataBindingHash: Sha256Hex;
  readonly initialExecutionBindingHash: Sha256Hex;
  readonly executionBindingHash: Sha256Hex; // current binding pada attempt final
  readonly rejectedRows: number;
  readonly conversionRowCount: number;
  readonly crossRowCount: number;
  readonly totalRowCount: number;
  readonly stagingCounts: ExactMoneyEm6StagingCountsResult;
  readonly columns: readonly ExactMoneyEm6ColumnSummary[];
  readonly archive: ExactMoneyEm6EvidenceArchiveDescriptor | null;
  readonly workspace?: ExactMoneyEm6WorkspaceDiagnosticDescriptor;
}
```

`recoveryState` exact: `new` untuk invocation terminal pertama pada run itu, `resumed` untuk terminal completion setelah crash/resume, dan `final_committed` untuk idempotent post-commit recovery response. `runExactMoneyEm6Migration` mengembalikan `ExactMoneyEm6RunResult` kecil. Pada success/post-commit, `reportHash` adalah nilai yang sama dengan legacy report `checksum`/immutable `exact_money_migration_reports.report_hash`; pada conversion/cross failure ia adalah checksum failure report canonical yang tidak committed. Status `failed_closed` hanya muncul pada summary failure error; invocation success selalu `pass`. `stagingCounts` adalah empat key fixed pada success dan serialized exact `{}` pada failure sesuai legacy scalar contract. `columns` adalah runtime/evidence summary superset yang memuat `sourceHash` dan sequence ranges; ia bukan berarti field tambahan itu masuk report digest v1 kecuali shape baseline canonical memang memuatnya. Tidak ada `rows` pada success result maupun failure error. `archive` selalu present sebagai object atau explicit `null`; pada failure preflight/binding sebelum evidence archive ada nilainya `null`. Workspace descriptor hanya diagnostic dan tidak wajib ada pada response production final; bila absent ia omitted, bukan null.

Error contract exact. `owner_correction_use_accounting_failed` memakai summary khusus karena failure terjadi setelah binding/workspace evidence ada tetapi sebelum canonical failure report atau diagnostic archive ada; `reportHash:null` dan `archive:null` adalah bagian contract, bukan omission. `diagnosticHash` adalah sha256 atas canonical small object `em6-owner-correction-use-accounting-diagnostic/v1` yang memuat artifact hash, validation-rules version, correction/used/unused counts, dan `firstUnusedMovementId`; detail row-level tetap dibaca dari workspace terminal, bukan dari list tak terbatas di error envelope.

```ts
interface ExactMoneyEm6FailureErrorEnvelope {
  readonly name: 'ExactMoneyEm6MigrationFailureError';
  readonly failureFormatVersion: 1;
}

interface ExactMoneyEm6EvidenceFailureErrorShape extends ExactMoneyEm6FailureErrorEnvelope {
  readonly failureKind: 'conversion_rejected' | 'cross_rejected';
  readonly summary: ExactMoneyEm6RunResult; // evidence failure selalu sudah sealed archive
}

interface ExactMoneyEm6PreflightFailureSummary {
  readonly resultFormatVersion: 1;
  readonly status: 'failed_closed';
  readonly schemaVersionBefore: number | null; // null bila user_version belum dapat dibaca
  readonly schemaVersionAfter: null;
  readonly reportHash: null;
  readonly preconditionEvidenceHash: null;
  readonly dataBindingHash: null;
  readonly executionBindingHash: null;
  readonly archive: null;
  readonly workspace: ExactMoneyEm6WorkspaceDiagnosticDescriptor | null;
}

interface ExactMoneyEm6PreflightFailureErrorShape extends ExactMoneyEm6FailureErrorEnvelope {
  readonly failureKind: 'preflight_failed';
  readonly summary: ExactMoneyEm6PreflightFailureSummary;
}

interface ExactMoneyEm6OwnerCorrectionUseAccountingFailureSummary {
  readonly resultFormatVersion: 1;
  readonly status: 'failed_closed';
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: null;
  readonly reportHash: null;
  readonly preconditionEvidenceHash: Sha256Hex;
  readonly initialPreconditionEvidenceHash: Sha256Hex;
  readonly currentPreconditionEvidenceHash: Sha256Hex;
  readonly dataBindingHash: Sha256Hex;
  readonly initialExecutionBindingHash: Sha256Hex;
  readonly executionBindingHash: Sha256Hex;
  readonly archive: null;
  readonly workspace: ExactMoneyEm6WorkspaceDiagnosticDescriptor;
  readonly ownerCorrectionUseAccounting: {
    readonly artifactContentHash: Sha256Hex;
    readonly validationRulesVersion: 'movement-cost-owner-corrections-validation/v1';
    readonly correctionCount: number;
    readonly usedCorrectionCount: number;
    readonly unusedCorrectionCount: number;
    readonly firstUnusedMovementId: string;
    readonly diagnosticHash: Sha256Hex;
  };
}

interface ExactMoneyEm6OwnerCorrectionUseAccountingFailureErrorShape extends ExactMoneyEm6FailureErrorEnvelope {
  readonly failureKind: 'owner_correction_use_accounting_failed';
  readonly summary: ExactMoneyEm6OwnerCorrectionUseAccountingFailureSummary;
}

type ExactMoneyEm6FailureErrorShape =
  | ExactMoneyEm6EvidenceFailureErrorShape
  | ExactMoneyEm6PreflightFailureErrorShape
  | ExactMoneyEm6OwnerCorrectionUseAccountingFailureErrorShape;

interface ExactMoneyEm6QuarantineErrorShape {
  readonly name: 'ExactMoneyEm6QuarantineError';
  readonly quarantineFormatVersion: 1;
  readonly reason: string;
  readonly recoveryState: 'quarantined';
  readonly userVersionObserved: number | null;
  readonly dataBindingHash: Sha256Hex | null;
  readonly executionBindingHash: Sha256Hex | null;
  readonly archive: ExactMoneyEm6EvidenceArchiveDescriptor | null;
  readonly workspace: ExactMoneyEm6WorkspaceDiagnosticDescriptor | null;
}
```

Accessor resmi minimal:

```ts
interface ExactMoneyEm6EvidenceAccessorOptions {
  readonly verifyIncremental?: boolean; // default true; false hanya test diagnostic explicit
  readonly batchSizeHint?: number;      // bounded positive integer, bukan correctness input
}

type ExactMoneyEm6Outcome = 'converted' | 'already_exact' | 'null_preserved' | 'rejected' | 'owner_corrected';
type ExactMoneyEm6SourceRepresentation = 'existing_exact_integer' | 'integer_scale0' | 'null' | 'real_shortest_round_trip' | 'unsupported';

interface ExactMoneyEm6ExecutionBindingEvent {
  readonly algorithm: 'em6-execution-binding-event/v1';
  readonly eventFormatVersion: 1;
  readonly sequence: number;
  readonly event: 'initial_seal' | 'renewal_reseal';
  readonly dataBindingHash: Sha256Hex;
  readonly initialPreconditionEvidenceHash: Sha256Hex;
  readonly previousCurrentPreconditionEvidenceHash: Sha256Hex | null;
  readonly newCurrentPreconditionEvidenceHash: Sha256Hex;
  readonly initialExecutionBindingHash: Sha256Hex;
  readonly previousCurrentExecutionBindingHash: Sha256Hex | null;
  readonly newCurrentExecutionBindingHash: Sha256Hex;
  readonly artifactHashes: { readonly [artifactKind: string]: Sha256Hex };
  readonly executionWindowId: string;
  readonly executionWindowStart: string;
  readonly executionWindowEnd: string;
  readonly backupId: string;
  readonly backupCreatedAt: string;
  readonly restoreDrillId: string;
  readonly restoreDrillVerifiedAt: string;
  readonly processPolicyVersion: string;
  readonly reason: string;
  readonly actor: string;
  readonly approvedBy: string;
  readonly createdAt: string; // ISO-8601 UTC execution audit timestamp
}

interface ExactMoneyEm6CleansingEvidenceRow {
  readonly table: string;
  readonly column: string;
  readonly rowId: string;
  readonly outcome: ExactMoneyEm6Outcome;
  readonly sourceRepresentation: ExactMoneyEm6SourceRepresentation;
  readonly sourceValue: string | null;
  readonly shortestRoundTripEvidence: string | null;
  readonly scaleViolation: boolean;
  readonly exactOutput: string | null;
  readonly exactOutputHash: Sha256Hex | null;
  readonly unconvertibleValue: string | null;
  readonly rejectionReason: string | null;
  readonly proposedOwnerAction: 'none' | 'manual_correction_required';
  readonly ownerCorrectionEvidenceHash?: Sha256Hex; // present hanya owner_corrected
  readonly reconstructionEvidenceHash?: Sha256Hex;  // present hanya owner_corrected
}

interface ExactMoneyEm6SaleSplitCrossEvidenceRow {
  readonly table: 'sale_documents';
  readonly column: 'exact_split';
  readonly rowId: string;
  readonly outcome: 'rejected';
  readonly sourceValue: null;
  readonly exactOutput: null;
  readonly rejectionReason: string;
  readonly proposedOwnerAction: 'manual_correction_required';
}

interface ExactMoneyEm6PaymentConflictCrossEvidenceRow {
  readonly table: 'payment_allocations';
  readonly column: 'amount';
  readonly rowId: string;
  readonly outcome: 'rejected';
  readonly sourceValue: string | null;
  readonly exactOutput: string | null;
  readonly rejectionReason: string;
  readonly proposedOwnerAction: 'manual_correction_required';
}

type ExactMoneyEm6EvidenceRow =
  | ExactMoneyEm6CleansingEvidenceRow
  | ExactMoneyEm6SaleSplitCrossEvidenceRow
  | ExactMoneyEm6PaymentConflictCrossEvidenceRow;

interface ExactMoneyEm6SequenceRange {
  readonly rowCount: number;
  readonly firstSeq?: number; // absent bila rowCount=0
  readonly lastSeq?: number;  // absent bila rowCount=0
}

interface ExactMoneyEm6ChunkDescriptor {
  readonly chunkIndex: number;
  readonly logicalLocator: string;
  readonly firstSeq: number;
  readonly lastSeq: number;
  readonly rowCount: number;
  readonly uncompressedSha256: Sha256Hex;
  readonly compressedSha256: Sha256Hex;
  readonly uncompressedByteCount: number;
  readonly compressedByteCount: number;
}

interface ExactMoneyEm6EvidenceManifest {
  readonly manifestFormatVersion: 1;
  readonly archiveFormat: 'jsonl-gzip-chunked-v1';
  readonly ordering: 'em6-logical-column-major-v1';
  readonly chunking: {
    readonly maxLinesPerChunk: 100000;
    readonly maxUncompressedBytesPerChunk: 67108864;
  };
  readonly em6DataBindingHash: Sha256Hex;
  readonly inputInventoryHash: Sha256Hex;
  readonly conversionSpecHash: Sha256Hex;
  readonly executionContractHash: Sha256Hex;
  readonly initialPreconditionEvidenceHash: Sha256Hex;
  readonly currentPreconditionEvidenceHash: Sha256Hex;
  readonly initialExecutionBindingHash: Sha256Hex;
  readonly currentExecutionBindingHash: Sha256Hex;
  readonly executionBindingEvents: readonly ExactMoneyEm6ExecutionBindingEvent[];
  readonly reportHash: Sha256Hex;
  readonly reportDigestAlgorithm: 'em6-legacy-canonical-json-sha256-v1';
  readonly conversionRowCount: number;
  readonly crossRowCount: number;
  readonly totalRowCount: number;
  readonly columnRanges: readonly (ExactMoneyEm6SequenceRange & {
    readonly table: string;
    readonly column: string;
    readonly scannedCount: number;
    readonly convertedCount: number;
    readonly alreadyExactCount: number;
    readonly nullPreservedCount: number;
    readonly rejectedCount: number;
    readonly ownerCorrectedCount: number;
    readonly exactOutputHash: Sha256Hex;
    readonly sourceHash: Sha256Hex;
  })[];
  readonly crossRanges: readonly (ExactMoneyEm6SequenceRange & {
    readonly rowType: 'sale_exact_split' | 'payment_fraud_conflict';
  })[];
  readonly chunkCount: number;
  readonly chunkDescriptors: readonly ExactMoneyEm6ChunkDescriptor[];
  readonly logicalRowChainDigest: Sha256Hex;
  readonly artifactByteChainDigest: Sha256Hex;
  readonly wholePayloadUncompressedSha256: Sha256Hex;
  readonly totalCanonicalUncompressedByteCount: number;
  readonly totalCompressedByteCount: number;
  readonly gzipSettings: {
    readonly mtime: 0;
    readonly originalFilename: false;
    readonly compressionLevel: number;
  };
  readonly logicalLocator: string;
  readonly manifestHash: Sha256Hex;
}

interface ExactMoneyEm6EvidenceAccessors {
  openEm6EvidenceRows(descriptor: ExactMoneyEm6EvidenceArchiveDescriptor, options?: ExactMoneyEm6EvidenceAccessorOptions): AsyncIterable<ExactMoneyEm6EvidenceRow>;
  openEm6ColumnRows(descriptor: ExactMoneyEm6EvidenceArchiveDescriptor, table: string, column: string, options?: ExactMoneyEm6EvidenceAccessorOptions): AsyncIterable<ExactMoneyEm6CleansingEvidenceRow>;
  openEm6RejectedRows(descriptor: ExactMoneyEm6EvidenceArchiveDescriptor, options?: ExactMoneyEm6EvidenceAccessorOptions): AsyncIterable<ExactMoneyEm6EvidenceRow>;
  readEm6EvidenceManifest(descriptor: ExactMoneyEm6EvidenceArchiveDescriptor): Promise<ExactMoneyEm6EvidenceManifest>;
}
```

Row union di atas adalah transport exact untuk baseline pasca-WS-01; conditional provenance keys tetap absent untuk outcome selain `owner_corrected`, bukan `undefined` serialized/null. `executionBindingEvents` memakai event object canonical exact di atas; sequence zero-based contiguous dengan event `0` selalu `initial_seal` (`previousCurrent*`=null), setiap renewal berikutnya `renewal_reseal` dengan previous hash byte-equal current event sebelumnya, dan `createdAt` berformat ISO-8601 UTC `YYYY-MM-DDTHH:mm:ss.sssZ`. Reader harus menolak event malformed/unknown version, unknown artifact kind menurut inventory/spec, sequence gap, wrong initial/previous shape, atau hash continuity mismatch. Accessor tidak boleh materialisasi total rows, harus memverifikasi canonical bytes/hash/sequence incrementally sesuai manifest, dan harus fail closed pada truncation/corruption. `openEm6ColumnRows` wajib fail closed bila `(table,column)` tidak ada dalam conversion-spec/manifest atau bila range yang diminta adalah cross range. Caller production boleh mensequentialkan consumption; tidak ada requirement random-access semua rows di heap.

Serialization compatibility: serialized result/descriptor/manifest/sidecar JSON memakai camelCase exact di atas plus root version/algorithm field yang relevan. SQLite immutable metadata memakai snake_case SQL column names untuk nilai logical yang sama; mapping camelCase JSON ↔ snake_case SQL adalah exact satu-satu dan bukan semantic versioning terpisah. Serialized result/descriptor JSON memakai camelCase exact di atas plus root version field. Reader wajib menolak unknown `resultFormatVersion`, descriptor format, algorithm, missing required field, atau type mismatch. Migration compatibility tests wajib membuktikan serialized JSON output, failure error, quarantine error, dan accessors bekerja untuk success/conversion failure/cross failure/post-commit recovery. Untuk golden/small fixture tests, helper test-only boleh mematerialkan logical report lama dengan hard cap eksplisit ≤100k rows; helper itu tidak boleh dipakai production runtime/scale harness. Scale harness memakai counts, bukan `report.rows.length`.

## 7. Test strategy untuk 2,9M tanpa fixture penuh

Strategi tidak bergantung pada satu fixture raksasa yang brittle. correctness dibuktikan compositional, scaling dibuktikan pada titik besar representatif, dan production-copy rehearsal tetap gate akhir.

### 7.1 Correctness unit/golden

1. Differential/property tests streaming writer vs `sha256Canonical` lama untuk object kecil: key order, Unicode/escaping, bigint, null/boolean/number, undefined omission, nested arrays/objects, sparse cross-evidence shape.
2. Golden checksum fixture kecil sebelum/sesudah refactor untuk success dan failure. Jika WS-01 mengubah row schema/outcome, golden diambil dari baseline pasca-WS-01.
3. Ordering tests integer row ids (`1,2,10`) dan text sale refs; row-major physical scan harus menghasilkan logical column-major digest sama.
4. Cross evidence tests: conversion rejection only, cross-only failure, sale-before-payment ordering, sparse object keys.
5. Archive roundtrip: decompress streaming, parse JSONL, verify sequence/count/chunk/manifest/logical chain/artifact chain/report digest.
6. Presence/sparse vectors: owner-corrected provenance present/absent exact, explicit-null core fields, cross sparse key sets, cash post-DDL source row hash legacy-vs-streaming.

### 7.2 Negative/security tests

- chunk truncated/corrupt/reordered/missing/extra line;
- manifest hash mismatch, chain mismatch, wrong installation/window/schema/app;
- unknown digest/archive algorithm fail closed;
- workspace binding mismatch fail closed dan tidak auto-delete;
- artifact consumption rollback ikut rollback saat final transaction gagal;
- final DB tanpa archive metadata tidak boleh dianggap chunked-valid;
- chunk valid secara gzip/hash tetapi row ordering salah atau cross range salah harus gagal pada archive replay gate sebelum final commit;
- window expiry diikuti renewal valid dengan data binding unchanged harus resume; report checksum tetap karena initial precondition hash frozen, sedangkan manifest/metadata current binding berubah; renewal setelah data change harus quarantine;
- dua invocation workspace dengan binding sama tidak dapat menulis bersamaan; lock loss/fencing mismatch quarantine;
- ATTACH lifecycle failure harus terjadi sebelum final transaction dan tidak meninggalkan consumption marker;
- scalar/spec/summary/staging-count tampering pada replay inputs harus gagal, bukan hanya row ordering tampering;
- JSONL valid-parse tetapi noncanonical bytes harus gagal byte-equality validation;
- zero rows/zero chunks golden manifest/chain/report digest harus pass;
- post-commit recovery dengan workspace intentionally absent tetapi immutable DB+archive complete harus masuk `final_committed`.

### 7.3 Resume/fault-injection

Gunakan batch/chunk kecil agar banyak boundary tercakup tanpa data besar:

- kill mid-scan sebelum commit batch → batch diulang;
- kill setelah batch commit → tidak ada duplicate/gap;
- kill mid-cross validation, mid-archive chunk, sebelum manifest seal;
- kill sebelum final transaction, selama final transaction, dan **setelah successful commit tetapi sebelum client response/operator output**;
- crash setelah chunk rename sebelum checkpoint, setelah manifest rename sebelum `archive_state`, dan sealed files without DB metadata; recovery harus verify-then-adopt atau quarantine, never overwrite silent;
- resume dua kali berturut-turut menghasilkan report checksum sama;
- post-commit resume masuk `final_committed`, tidak scan/consume/DDL ulang, dan mengembalikan descriptor kecil yang sama;
- artifact single-use tidak consumed pada failure pre-final;
- owner-correction validated tetapi unused menghasilkan terminal `owner_correction_use_accounting_failed`: transition terjadi sebelum staging/archive, `reportHash=null`, `archive=null`, diagnostic workspace row ditulis, dan raw validation exception tidak escape.

### 7.4 Scale/memory

1. CI/regression routine: synthetic kecil dengan chunk size sangat kecil + existing EM6/EM7/EM8/EM9/EM10 chain tests.
2. Scale harness ops: 100k, 250k, 500k, dan 1M sales. 500k adalah regression minimum karena di situlah fatal OOM terjadi; 1M adalah headroom menuju 2,9M.
3. Jalankan memory acceptance dengan `--max-old-space-size=512`; catat `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, `rss` per phase, throughput, disk workspace/archive/WAL, max canonical row bytes, SQLite cache/temp posture, dan peak ratio 1M/500k.
4. Ukur final transaction/lock/WAL eksplisit: final write-lock duration, semantic/fraud revalidation time outside transaction, in-transaction consistency-check time, WAL bytes, checkpoint time, `INSERT ... SELECT` time per staging table, rollback time on forced failure, commit-to-response gap, dan maximum artifact/window slack.
5. Jalankan adversarial memory fixtures cross-rejection rate 100% dan owner-correction saturation sesuai section 5.
6. Scaling proof compositional: karena tidak ada cross-row state selain counters/hash state yang konstan, correctness pada boundary plus ordering tests mencakup arbitrary `N`; fixture 2,9M tidak perlu committed ke repo.
7. Production-copy rehearsal tetap wajib sebelum owner GO karena shape data nyata, distribusi string/null/rejection, IO disk, dan operational packaging tidak dapat digantikan synthetic fixture.

## 8. Estimasi implementasi files/LOC

Estimasi order-of-magnitude, bukan commitment exact:

| Area | File utama | Perkiraan LOC touched/baru |
|---|---|---:|
| canonical streaming writer | `src/lib/canonical-json-stream.ts` atau `src/db/exact-money-canonical-stream.ts` baru | 300–500 |
| conversion scan refactor | `src/db/exact-money-conversion.ts` | 400–700 |
| workspace sidecar | `src/db/exact-money-em6-workspace.ts` baru | 650–950 |
| archive chunk/manifest | `src/db/exact-money-em6-evidence-archive.ts` baru | 450–700 |
| orchestration/final migration | `src/db/exact-money-em6-migration.ts` | 800–1.200 |
| verifier backward-compat | `src/db/backup-lane-schema.ts` | 300–550 |
| operator/production wiring | `exact-money-production-migration.ts`, `exact-money-operator-entrypoint.ts` | 150–350 |
| EM7/EM10 metadata integration | `exact-money-em7-migration.ts`, `exact-money-em10-retirement.ts` | 100–250 |
| static guard bila perlu | `scripts/check-exact-money-static.ts` + baseline | 75–180 |
| scale harness/evidence ops | `ops/migration-scaling-curve-2026-12/*` | 100–250 |
| **Total production/ops** | **±11–15 files** | **±3.300–5.600 LOC** |
| **Tests** | unit/integration/resume/scale/chain, ±8–12 files | **±2.300–3.900 LOC** |

Estimasi effort tetap konsisten dengan program R2: **10–15 engineer-days implementation** plus **2–4 engineer-days measurement/scale validation**, dengan confidence medium-low karena atomicity, digest byte-parity, dan resume semantics saling berinteraksi.

## 9. Risiko, batasan, dan acceptance criteria

### Risiko utama

1. **IO bertambah.** Digest/verification membaca ulang workspace/archive. Ini menukar failure non-finite memory dengan IO linear yang finite.
2. **Disk besar.** Row evidence production dapat mencapai orde gigabytes bahkan terkompresi. Disk preflight dan retention artifact harus eksplisit.
3. **Final transaction tetap besar.** Chunking tidak menghapus atomic write final; ia menghindari scan/hash/staging preparation diulang. WAL/disk final harus diukur.
4. **Gzip byte reproducibility.** Logical identity ada pada uncompressed canonical bytes; compressed hash hanya integrity byte artifact. Jangan mengklaim compressed bytes portable deterministic lintas zlib/platform.
5. **Digest v1 mahal secara logical karena rows diduplikasi.** Ini harga backward compatibility. V2 hanya melalui owner decision.
6. **WS-01 dependency.** Owner-correction semantics dapat mengubah row report shape/counts. R3-08 menetapkan WS-01 streaming/count/hash/accessor contract harus selesai/terratifikasi sebelum WS-02 implementation; tidak ada negosiasi interface di runtime lane.
7. **Archive loss.** Karena rows tidak embedded di DB, kehilangan chunks menurunkan verifiability evidence. Packaging/backup artifact adalah control wajib.

### Acceptance criteria implementasi

Lane implementasi hanya selesai bila semua benar:

- golden checksum byte-exact untuk logical fixture sama;
- 100k/250k/500k/1M complete tanpa `RangeError` atau heap OOM;
- memory bounded acceptance pass pada budget heap/RSS yang ditetapkan, termasuk adversarial cross/owner-correction fixtures;
- kill/resume matrix pass tanpa duplicate/gap, tanpa artifact consumption prematur, dan dengan post-commit/pre-response recovery `final_committed`;
- archive replay membuktikan rows plus scalar/spec/staging equation merekonstruksi report checksum yang sama sebelum seal/final; negative corruption/order/scalar/canonical-byte tests pass;
- logical row chain dan artifact byte chain diverifikasi terpisah;
- execution-window renewal dengan unchanged data binding pass under initial-precondition checksum semantics; renewal after data change quarantine;
- workspace concurrency/lock/fencing dan ATTACH lifecycle tests pass;
- runtime API result/error/descriptor/accessor versioned exact diverifikasi tidak memuat rows dan seluruh consumer yang terdaftar sudah migrasi;
- EM7 tetap menerima valid EM6 dan menolak metadata/algorithm invalid;
- verifier tidak lagi monolithic, canonical byte proof/zero-row edge cases pass, dan legacy absence discriminator eksplisit;
- final transaction artifact consumption rollback terbukti atomic;
- final write-lock, pre-final validation, WAL bytes, checkpoint, insert-select, rollback, commit-to-response gap, query plans, dan window slack measured; owner production threshold residual tetap explicit sebelum cutover;
- disk/memory/time scaling artifacts disimpan di `ops/`;
- `npm run verify` hijau;
- ringkasan final menyatakan EM6-only: production migration chain belum terbukti feasible karena EM7+ masih memerlukan measurement/redesign downstream;
- owner gate Patrick tetap sebelum merge/cutover.

Desain ini tidak memberi GO production migration. Ia hanya mendefinisikan perbaikan blocker WS-02. Production GO tetap membutuhkan WS-01, archive-cutoff/bridge atau fallback full-migration decision, rehearsal production-copy, regenerated runbook, dan owner decision sesuai program R2.
