# Desain rekayasa ulang EM6 streaming/chunked untuk skala produksi

Tanggal: 2026-12
Status: **desain bersih untuk implementasi WS-02; belum ada implementasi**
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

Desain ini tetap dibutuhkan walaupun owner memilih archive-cutoff. Analisis cutoff merekomendasikan **14 hari kalender** sebagai hot window awal, tetapi pada envelope tinggi tetap menghasilkan ±56k sale documents dan ±562k core rows; itu jauh di atas success proof 3k dan masih memerlukan EM6 yang memory-safe. Archive-cutoff mengurangi volume, bukan menghapus blocker correctness streaming.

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

### 2.5 Canonical stream writer

Implementasi memerlukan modul baru sekelas `src/lib/canonical-json-stream.ts` atau `src/db/exact-money-canonical-stream.ts` dengan dua level API:

1. primitive writer untuk scalar/object kecil yang byte-parity dengan `stableReportJson`;
2. schema-specific emitters untuk report EM6 yang dapat streaming iterable rows tanpa materialisasi array.

Untuk menghindari duplikasi disk yang tidak perlu, high-volume conversion rows **tidak** menyimpan canonical JSON terpisah di workspace. Workspace menyimpan structured typed fields; emitter schema-specific merekonstruksi canonical bytes satu row pada demand. Parity emitter dibuktikan golden/differential test. Cross evidence jumlahnya kecil tetapi sparse, sehingga canonical bytes object cross boleh disimpan persis di workspace.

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
- column report: `alreadyExactCount`, `column`, `convertedCount`, `exactOutputHash`, `mutable`, `nullPreservedCount`, `rejectedCount`, `rowIdColumn`, `rows`, `scannedCount`, `table`, `targetColumn`;
- cleansing row report: `column`, `exactOutput`, `exactOutputHash`, `outcome`, `proposedOwnerAction`, `rejectionReason`, `rowId`, `scaleViolation`, `shortestRoundTripEvidence`, `sourceRepresentation`, `sourceValue`, `table`, `unconvertibleValue`.

Ordering tersebut adalah contoh derivatif untuk membantu implementer, bukan lisensi hardcode yang mengabaikan WS-01. Golden differential test terhadap baseline implementation tetap authority.

## 3. Arsitektur pipeline dan workspace resumable

### 3.1 Fase 0 — preflight non-consuming dan binding

Sebelum scan:

1. validasi precondition lengkap dengan `consumeArtifact:false`;
2. hitung `preconditionEvidenceHash` deterministic yang sama dengan yang nanti dikonsumsi final;
3. recompute/verify semantic snapshot live sesuai validator existing;
4. hitung `fraud_payment_input_digest` streaming atas `fraud_sale_payment_evidence ORDER BY allocation_id` memakai canonical database row encoding, karena table ini dipakai EM6 tetapi tidak tercakup semantic snapshot formatVersion 2;
5. validasi setiap `rowIdColumn` conversion non-null dan unique sebelum keyset pagination dianggap resume-safe;
6. bentuk `em6_input_binding_hash` dari installation id, database locator/relative filename yang operator berikan, schema/app version, backup/drill ids, execution window, artifact hashes, semantic snapshot checksum, fraud digest, conversion-spec hash, dan algorithm label. Locator bukan cryptographic proof; content/provenance hash yang menjadi identity, tetapi locator mencegah operator diam-diam memakai workspace untuk file lain;
7. preflight disk free untuk workspace, archive, dan rollback/WAL final.

Workspace key diturunkan deterministic dari binding tersebut. Session dengan binding berbeda **fail closed**; operator yang sadar harus menghapus/quarantine workspace secara eksplisit, bukan auto-delete.

Batas threat model: writer-stop/serial lock tetap operational boundary. Binding dapat mendeteksi net change antara preflight dan final, tetapi tidak dapat membuktikan serangan revert-to-identical-state oleh host attacker yang sangat kuat. Itu konsisten dengan boundary evidence existing dan harus tetap didokumentasikan.

### 3.2 Fase 1 — scan conversion row-major, evidence column-major

Scan conversion dilakukan sekali per table, bukan sekali per kolom, tetapi tetap merupakan **scan sempit conversion fields**. Ini penting untuk parity failure behavior: implementasi lama tidak membaca/men-hash full source row sebelum conversion scan bersih, sehingga desain baru juga tidak boleh memasukkan pekerjaan staging yang dapat throw/mengubah outcome saat conversion rejection ada.

- table order physical deterministic: `items`, `cash_sessions`, `receivable_reminder_outbox_items`, `movements`, `sale_documents`, `payment_allocations`;
- setiap table dibaca keyset pagination `ORDER BY rowIdColumn`, batch tetap;
- query hanya membaca row id, legacy conversion values, dan existing exact values yang dibutuhkan conversion specs;
- setiap row dievaluasi dengan conversion semantics yang sama untuk semua conversion columns table itu;
- cash sessions tetap memakai override report `mutable:false` seperti EM6 sekarang;
- evidence per conversion column ditulis normalized ke workspace.

Setiap batch menulis dalam satu transaksi workspace:

- evidence rows batch;
- cursor keyset terakhir dan counters;
- checkpoint batch.

Crash di tengah batch berarti batch rollback dan diulang. Crash setelah commit tidak mengulang batch. Batch boundary tidak memengaruhi digest. `group_projection` belum diisi pada fase ini.

### 3.3 Schema workspace konseptual

Workspace adalah SQLite sidecar migration-only, bukan runtime overlay dan bukan authority. Nama file deterministic dari binding, misalnya `<database>.em6-workspace.sqlite` atau path ops explicit.

Tabel minimal:

1. `session_meta` — binding hash, algorithm labels, schema/app/installation/window/backup ids, phase status, created/updated time.
2. `scan_checkpoint` — table name, last typed row id, last `table_row_ordinal`, completed flag, batch count.
3. `conversion_evidence` — satu row per `(column_ordinal, table_row_ordinal)`:
   - `column_ordinal` sebagai referensi normalized ke conversion spec, bukan duplikasi table/column names di setiap row;
   - row key typed dan canonical;
   - outcome, source representation/value, shortest-round-trip evidence, scale violation;
   - exact units typed integer/null, exact output string/hash;
   - unconvertible value, rejection reason, proposed owner action;
   - optional owner-correction provenance fields persis seperti baseline WS-01 bila sudah ada.

   Jangan menyimpan `canonical_row_json` untuk high-volume conversion rows; canonical bytes direkonstruksi deterministic oleh emitter. Bila implementer memilih menyimpan diagnostic row hash/byte count, itu harus kecil fixed-size dan bukan payload canonical.
4. `group_projection` per logical table atau satu schema wide-equivalent, diisi hanya setelah conversion scan terbukti bersih:
   - typed outputs/source evidence untuk semua conversion fields satu business row;
   - `conversion_status`, `source_row_hash`, `exact_row_hash`;
   - validation inputs kecil seperti sale exact split values dan payment fraud amount.
5. `cross_evidence` — canonical sparse rejection object, detection sequence, table/column/row key, phase.
6. `column_summary` — counters, source hash, exact output hash, completed digest flags.
7. `archive_state` — chunk count, payload/file hashes, chain digest, manifest hash, sealed flag.

`conversion_evidence` adalah payload evidence lengkap. `group_projection` sengaja redundant kecil untuk membuat final SQL dan cross validation efisien; ia bukan evidence canonical tambahan.

### 3.4 Fase 2 — failure bila conversion rejected

Setelah scan semua table selesai, column summaries dihitung streaming. Jika ada conversion rejection:

1. tidak ada cross validation yang dimasukkan ke logical failure report, sesuai behavior lama;
2. failure report digest dihitung streaming dari conversion rows saja;
3. row evidence diarchive chunked;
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

Jika cross rejection ada, failure report digest adalah conversion rows + cross rows dalam urutan invariant. Jika bersih, pipeline lanjut ke archive/final.

### 3.6 Fase 4 — archive seal lalu final atomic transaction

Archive harus sealed dan diverifikasi **sebelum** final transaction. Ini menghindari state pasca-commit di mana DB menunjuk archive yang belum lengkap. Urutan seal yang benar menghindari circular dependency karena manifest memuat report checksum:

1. scan/cross validation selesai dan column summaries final;
2. tulis seluruh chunk JSONL gzip dari logical evidence order, hitung hash/chains, tetapi jangan tulis manifest final dulu;
3. hitung report checksum streaming dari workspace (atau replay archive yang sudah diverifikasi) memakai duplikasi logical v1;
4. tulis manifest final berisi report checksum, chain digest, counts, binding, dan chunk descriptors;
5. verifikasi ulang manifest + semua chunk streaming sebelum final transaction;
6. baru masuk `applyMigrations`.

Di dalam `applyMigrations` final transaction:

1. validasi ulang precondition lengkap dengan `consumeArtifact:true`; konsumsi rollback bersama migration;
2. verify input binding masih sama, termasuk semantic snapshot dan fraud input digest;
3. attach workspace read-only/verified;
4. jalankan DDL EM6;
5. apply mutable conversions dengan SQL set-based atau batched iterator yang membaca typed outputs workspace;
6. insert staging rows dengan `INSERT ... SELECT` yang meng-join source rows ke `group_projection`; JavaScript tidak mematerialisasi rows;
7. jalankan staging coverage dan foreign-key validation yang sama;
8. insert report summary, column summaries, dan evidence metadata memakai counts/hashes workspace;
9. commit.

Crash sebelum/di dalam final transaction: SQLite rollback membuat artifact consumption ikut rollback; resume mengulang final transaction dengan workspace/archive yang sudah sealed. Crash setelah commit: `user_version` dan immutable report rows adalah authority; workspace hanya diagnostic/recovery artifact.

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
  manifest.json
```

Setiap JSONL line adalah tepat satu emitted canonical row object plus `\n`. Logical sequence zero-based:

1. semua conversion rows dalam ordering canonical section 2.3;
2. semua cross rows yang memang termasuk logical report, dalam `cross_seq`.

Tidak ada envelope per line karena row object sendiri sudah canonical dan manifest memakai count/boundary. Chunk ditutup deterministic ketika mencapai salah satu limit format, misalnya 100.000 lines atau 64 MiB uncompressed; constants harus ditulis di manifest. Chunk boundary tidak mengubah report digest.

Setiap chunk ditulis ke temporary file, flush/fsync, rename atomic, lalu checkpoint workspace. Manifest ditulis terakhir dengan pola temp+rename yang sama. Artifact mismatch setelah seal harus fail closed, bukan ditimpa otomatis.

### 4.2 Hash chain

Untuk setiap chunk:

```text
uncompressed_sha256 = sha256(canonical JSONL bytes sebelum gzip)
compressed_sha256   = sha256(bytes file .jsonl.gz)
```

Chain digest domain-separated:

```text
chain0  = sha256("kasir-sendiri/em6-row-evidence-chain/v1\0")
chainN  = sha256(chain(N-1)
          || raw32(uncompressed_sha256N)
          || raw32(compressed_sha256N)
          || u64be(first_seqN)
          || u64be(last_seqN)
          || u64be(row_countN))
```

`raw32` adalah digest binary 32 byte, bukan hex string. Setiap `chainN` dalam rumus juga berarti raw 32-byte digest; hex hanya representasi penyimpanan/tampilan. U64 big-endian menghilangkan ambiguity decimal/concatenation. Manifest kecil berisi:

- format/algorithm labels, ordering label, chunking constants;
- installation/database/schema/app/backup/window binding;
- `preconditionEvidenceHash`, report checksum, report digest algorithm;
- conversion row count, cross row count, total canonical row count;
- per-column counts/hashes dan sequence ranges;
- chunk descriptors dan final `chain_digest`;
- total canonical/uncompressed/compressed bytes;
- gzip settings (`mtime=0`, no original filename, fixed compression level).

`manifest_hash` adalah SHA-256 atas byte canonical manifest dengan properti `manifestHash` dihilangkan. Canonicalization memakai aturan JSON deterministic yang sama (key sort UTF-16, array order, shortest-round-trip number, string escaping JSON) tetapi ditulis melalui streaming writer dengan hard cap 1 MiB; jangan memakai budget 64 KiB `canonicalJson` approval artifact karena jumlah chunk production dapat melewati budget itu walau manifest tetap jauh lebih kecil daripada payload. Payload row evidence tidak boleh masuk manifest. Gzip compressed-byte reproducibility tidak boleh menjadi identity logical; identity rows adalah uncompressed canonical JSONL hash/chain. Compressed hash adalah integrity artifact byte yang benar-benar disimpan.

### 4.3 Metadata immutable di database

EM6 DDL harus menambah table metadata terpisah, misalnya `exact_money_migration_report_evidence`, agar database lama yang tidak punya table ini tetap dapat dikenali sebagai legacy layout:

- `slice_id` PK/FK ke `exact_money_migration_reports`;
- `format_version`;
- `report_digest_algorithm`;
- `row_evidence_archive_format` (`jsonl-gzip-chunked-v1`);
- `ordering`;
- conversion/cross/total row counts;
- chunk count;
- `manifest_hash`, `chain_digest`, whole-payload uncompressed sha256;
- byte totals;
- archive locator logical/relative, dengan catatan path bukan identity;
- timestamp metadata.

Tabel harus dilindungi trigger immutable yang sama seperti report/column evidence. Insert dilakukan dalam transaksi final yang sama.

### 4.4 Mengapa metadata terpisah, bukan kolom baru di report table

Menambah kolom baru pada `exact_money_migration_reports` memang mudah untuk database baru, tetapi database rehearsal/dev yang sudah berada di schema 901 dengan implementation lama tidak akan menjalankan DDL EM6 ulang. Tabel metadata terpisah memberi discriminator bersih:

- table ada + row valid → chunked streaming evidence;
- table tidak ada → legacy monolithic v1 layout;
- table ada tetapi row/algorithm/hash tidak valid → fail closed, bukan fallback silent.

## 5. Memory bound proof

Definisi:

- `N`: total source rows pada table relevant;
- `E`: total conversion evidence rows, linear terhadap `N`;
- `B`: batch size konstan;
- `W`: byte maksimum satu source row;
- `R`: byte maksimum satu canonical evidence row;
- `M`: metadata session/counters/config konstan;
- `S`: SQLite page/cache budget yang dikonfigurasi bounded;
- `G`: gzip/stream buffer konstan;
- `H`: state SHA-256/active iterator konstan atau linear terhadap jumlah kolom tetap (14), bukan `N`.

Live heap/implementation memory target:

```text
O(B × (W + Ctable × R) + R + M + S + G + H)
```

`B`, jumlah kolom per table, `M`, `S`, `G`, dan `H` tidak tumbuh dengan `N`. Karena itu memory tidak linear terhadap row count. Disk workspace/archive tetap `O(E × R)` dan memang disengaja.

Argumen komponen:

1. scan hanya menyimpan batch sumber dan batch evidence sebelum commit workspace;
2. tidak ada `WorkRow[]` total, `column.report.rows` total, `outputs[]` total, `Map` seluruh conversion/fraud evidence, atau `flatMap` rows;
3. canonical row ditulis per-row; writer tidak membuat string array total;
4. digest dua pass membaca workspace dari disk, menaikkan IO linear tetapi bukan heap;
5. archive gzip/JSONL memakai stream bounded;
6. final staging insert memakai SQL set-based/iterator; JS tidak menampung row staging total;
7. verifier memakai iterator dan streaming hash yang sama;
8. final transaction dapat menghasilkan WAL/rollback bytes linear di disk, tetapi itu bukan heap JavaScript dan harus dihitung dalam disk preflight.

Negative static invariants yang harus dijaga:

- tidak ada `.all()` pada scan/staging tak terbatas di path EM6 production-scale;
- tidak ada `sha256Canonical(reportObjectWithRows)` untuk row evidence besar;
- tidak ada `columns.flatMap(...rows...)` di migration/verifier;
- tidak ada `new Map` seukuran conversion/fraud evidence;
- tidak ada array fragment/hash input yang tumbuh dengan `N` di JS heap.

Acceptance proof bukan sekadar argumen: 500k dan 1M fixture harus pass dengan `--max-old-space-size=512` atau budget yang lebih ketat yang dipilih implementer, sambil mencatat `heapUsed`, `external`, `arrayBuffers`, dan `rss` per fase. Bila satu row legitimate sangat besar, memory boleh bergantung pada `R`; tidak boleh bergantung pada akumulasi `N × R`.

## 6. Backward-compatible evidence verification

### 6.1 Compatibility digest dan EM7

Karena report digest v1 byte-exact, arti `exact_money_migration_reports.report_hash` tidak berubah. EM7 yang membandingkan supplied `em6ReportHash` dengan report row (`src/db/exact-money-em7-migration.ts`) tetap sah. Yang perlu ditambahkan hanya metadata validation fail-closed:

- bila metadata streaming ada, algorithm harus known (`em6-legacy-canonical-json-sha256-v1`) dan manifest/chain/counts konsisten;
- bila metadata tidak ada pada layout legacy, verifier boleh memakai legacy compatibility path hanya bila schema/state memang sesuai;
- algorithm/format unknown ditolak; tidak ada silent fallback.

### 6.2 Tiga mode verifier

`validateEm6SemanticEvidence` harus direkayasa ulang menjadi verifier streaming dengan mode eksplisit:

1. **Committed evidence verification** — membaca immutable DB summary/metadata, manifest, chunks, chain, counts, hash continuity, sequence continuity, dan recompute report digest streaming dari archive/workspace tanpa materialisasi.
2. **Semantic recalculation verification** — pada state dual-write yang masih valid, scan ulang source/target secara streaming dengan conversion logic baseline, hitung column hashes/counts/report digest, lalu bandingkan dengan committed evidence.
3. **Legacy small-fixture compatibility** — untuk database/artifacts lama tanpa external archive, verifier boleh streaming-recalculate dari live state atau membaca evidence lama yang memang embedded; tetap tidak boleh membangun monolithic production-scale object.

Verifier tidak boleh mempercayai path archive sebagai provenance. Lokasi archive adalah input operator/artifact package; identity berasal dari manifest hash/chain yang hash-locked immutable di DB plus installation/schema/app/window binding.

### 6.3 Integrasi EM7/EM10/backup

- EM7 tetap hash-lock ke `report_hash`; tambahan descriptor archive hanya metadata reference, bukan artifact single-use dan bukan payload besar.
- EM10/migration report archive boleh menyimpan descriptor/hash/count/bytes external row evidence, bukan embedded rows. Ini konsisten dengan ADR 0026 bahwa artifact root kecil adalah commitment, sedangkan backup byte-level tetap evidence utama.
- Protected backup/migration artifact packaging harus memastikan `manifest.json` dan semua chunks ikut tersalin byte-identical. Verification package harus gagal bila chunk hilang meskipun manifest hash cocok.
- Hash chain membuktikan bytes tidak berubah; ia tidak membuktikan conversion semantics benar. Correctness semantik tetap dibuktikan oleh golden vector, differential tests, semantic recalculation, dan rehearsal. Ini selaras dengan temuan adversarial R21 bahwa signature/hash tidak menggantikan kebenaran semantik.

## 7. Test strategy untuk 2,9M tanpa fixture penuh

Strategi tidak bergantung pada satu fixture raksasa yang brittle. correctness dibuktikan compositional, scaling dibuktikan pada titik besar representatif, dan production-copy rehearsal tetap gate akhir.

### 7.1 Correctness unit/golden

1. Differential/property tests streaming writer vs `sha256Canonical` lama untuk object kecil: key order, Unicode/escaping, bigint, null/boolean/number, undefined omission, nested arrays/objects, sparse cross-evidence shape.
2. Golden checksum fixture kecil sebelum/sesudah refactor untuk success dan failure. Jika WS-01 mengubah row schema/outcome, golden diambil dari baseline pasca-WS-01.
3. Ordering tests integer row ids (`1,2,10`) dan text sale refs; row-major physical scan harus menghasilkan logical column-major digest sama.
4. Cross evidence tests: conversion rejection only, cross-only failure, sale-before-payment ordering, sparse object keys.
5. Archive roundtrip: decompress streaming, parse JSONL, verify sequence/count/chunk/manifest/chain/report digest.

### 7.2 Negative/security tests

- chunk truncated/corrupt/reordered/missing/extra line;
- manifest hash mismatch, chain mismatch, wrong installation/window/schema/app;
- unknown digest/archive algorithm fail closed;
- workspace binding mismatch fail closed dan tidak auto-delete;
- artifact consumption rollback ikut rollback saat final transaction gagal;
- final DB tanpa archive metadata tidak boleh dianggap chunked-valid.

### 7.3 Resume/fault-injection

Gunakan batch/chunk kecil agar banyak boundary tercakup tanpa data besar:

- kill mid-scan sebelum commit batch → batch diulang;
- kill setelah batch commit → tidak ada duplicate/gap;
- kill mid-cross validation, mid-archive chunk, sebelum manifest seal;
- kill sebelum final transaction dan selama final transaction;
- resume dua kali berturut-turut menghasilkan report checksum sama;
- artifact single-use tidak consumed pada failure pre-final.

### 7.4 Scale/memory

1. CI/regression routine: synthetic kecil dengan chunk size sangat kecil + existing EM6/EM7/EM8/EM9/EM10 chain tests.
2. Scale harness ops: 100k, 250k, 500k, dan 1M sales. 500k adalah regression minimum karena di situlah fatal OOM terjadi; 1M adalah headroom menuju 2,9M.
3. Jalankan memory acceptance dengan `--max-old-space-size=512`; catat memory per phase, throughput, disk workspace/archive/WAL, max canonical row bytes.
4. Scaling proof compositional: karena tidak ada cross-row state selain counters/hash state yang konstan, correctness pada boundary plus ordering tests mencakup arbitrary `N`; fixture 2,9M tidak perlu committed ke repo.
5. Production-copy rehearsal tetap wajib sebelum owner GO karena shape data nyata, distribusi string/null/rejection, IO disk, dan operational packaging tidak dapat digantikan synthetic fixture.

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
6. **WS-01 dependency.** Owner-correction semantics dapat mengubah row report shape/counts. Implementasi WS-02 harus memakai baseline pasca-WS-01 atau owner harus explicitly authorize sequencing lain.
7. **Archive loss.** Karena rows tidak embedded di DB, kehilangan chunks menurunkan verifiability evidence. Packaging/backup artifact adalah control wajib.

### Acceptance criteria implementasi

Lane implementasi hanya selesai bila semua benar:

- golden checksum byte-exact untuk logical fixture sama;
- 100k/250k/500k/1M complete tanpa `RangeError` atau heap OOM;
- memory bounded acceptance pass pada budget max-old-space yang ditetapkan;
- kill/resume matrix pass tanpa duplicate/gap dan tanpa artifact consumption prematur;
- archive roundtrip + negative corruption tests pass;
- EM7 tetap menerima valid EM6 dan menolak metadata/algorithm invalid;
- verifier tidak lagi monolithic;
- final transaction artifact consumption rollback terbukti atomic;
- disk/memory/time scaling artifacts disimpan di `ops/`;
- `npm run verify` hijau;
- owner gate Patrick tetap sebelum merge/cutover.

Desain ini tidak memberi GO production migration. Ia hanya mendefinisikan perbaikan blocker WS-02. Production GO tetap membutuhkan WS-01, archive-cutoff/bridge atau fallback full-migration decision, rehearsal production-copy, regenerated runbook, dan owner decision sesuai program R2.
