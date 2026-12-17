# Desain rekayasa ulang EM6 streaming/chunked untuk skala produksi

Tanggal: 2026-12
Status: **desain diamendemen r2 setelah adversarial NO-GO; belum ada implementasi**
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
5. Failure report conversion/cross exact scalar: `schemaVersionAfter=schemaVersionBefore`, `status='failed_closed'`, `foreignKeyCheckPassed=false`, `stagingCounts={}`. Success exact: `schemaVersionAfter=901`, `status='pass'`, `rejectedRows=0`, `foreignKeyCheckPassed=true`, dan `stagingCounts` aktual.
6. Manifest canonicalization menghilangkan hanya root property `manifestHash`; nested property kebetulan bernama sama tetap diserialkan.
7. Golden vectors wajib mencakup `owner_corrected`, `rejected`, `already_exact`, `null_preserved`, absent optional provenance, explicit-null core field, sale cross sparse row, dan payment cross sparse row.

#### 2.2.2 Input inventory contract: `em6-input-inventory/v1`

Sebelum scan, pipeline membangun canonical input inventory dengan format version `em6-input-inventory/v1`. Inventory adalah small canonical object; volatile timestamps/path tidak masuk inventory hash. Inventory minimal memuat:

| input | metode binding exact |
|---|---|
| installation/content identity | `installation_id` plus canonical database content identity yang diturunkan dari semantic snapshot, fraud digest, schema/app/conversion versions; identity ini bukan filesystem path |
| schema/app/conversion engine versions | schema version source, application version, conversion engine source version/commit atau build provenance yang tersedia |
| conversion specs | `conversion_spec_hash` |
| semantic snapshot tables | semantic snapshot formatVersion 2 checksum dan table checksums existing |
| `fraud_sale_payment_evidence` | `fraud_payment_input_digest` terpisah karena table tidak tercakup semantic snapshot |
| owner-correction artifact movement cost | absent/present flag, artifact format version/kind, validation-rules version, byte content hash, dan count setelah ingest bila artifact ada |
| digest/algorithm labels | report digest, row encoding, chain format, workspace/archive format versions |

`conversion_spec_hash` adalah SHA-256 canonical atas object small `formatVersion:1`, `algorithm:'em6-conversion-spec/v1'`, dan array specs dalam logical `ALL_COLUMNS` order. Setiap entry memuat `table`, `column`, `rowIdColumn`, `targetColumn`, `semantic`, `targetScale`, `nullable`, `legacyRepresentation`, raw `mutable` dari spec, `reportMutableEffective`, `writebackMutableEffective`, `existingExactColumn` absent/present+value, serta `ownerCorrectionSemanticsVersion` untuk kolom yang dapat dipengaruhi WS-01. Ini wajib menangkap override cash sessions saat ini: raw spec cash `mutable:true`, tetapi report/writeback effective `mutable:false` karena EM6 sengaja tidak mengisi cash exact columns. Jangan hanya men-hash raw array specs bila orchestration mempunyai override behavioral.

`fraud_payment_input_digest` memakai domain dan row chain exact berikut:

```text
domain = "kasir-sendiri/em6-fraud-payment-input/v1\0"
rows   = SELECT * FROM fraud_sale_payment_evidence ORDER BY allocation_id
digest = checksumExactMoneyRows(domain, rows).checksum
```

`allocation_id` adalah integer primary key sehingga ordering numeric SQLite deterministic. Row encoding adalah `canonicalExactMoneyDatabaseRow` yang sama dengan semantic snapshot: object keys disortir UTF-16, null/number/string exact, dan bigint ditulis `{"bigint":"decimal"}`. Setiap row canonical UTF-8 di-hash SHA-256 raw 32 byte lalu dimasukkan berurutan ke domain hash; tidak ada decimal concatenation ambiguity. Digest result disertai row count, canonical bytes, dan max row bytes sebagai metadata diagnostic, tetapi hanya checksum yang masuk binding.

`em6_input_inventory_hash` adalah SHA-256 canonical inventory object di atas. `em6_data_binding_hash` menghash object small berisi inventory hash, installation/content identity, schema/app/conversion engine versions, dan algorithm labels. Ia tidak berisi execution window timestamps, artifact locator, backup/drill timestamps, atau actor/process name.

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

Cross evidence, fraud evidence, owner corrections, dan correction provenance harus diperlakukan unbounded `O(N)` kecuali owner memberi hard bound numerik yang ditulis eksplisit di precondition. Tidak ada array/map total untuk kategori tersebut di JS heap. Cross evidence ditulis ke workspace dalam transaksi batch yang sama yang memproduksinya dan referensi batch dirilis setelah commit. Owner-correction artifact tidak boleh divalidasi menjadi `ReadonlyMap` total pada path WS-02: parser streaming memasukkan corrections ke table workspace SQLite ber-index per `movementId`, lalu lookup dilakukan per key/batch. Jika implementasi WS-01 final tetap mengekspos hanya `ReadonlyMap` total untuk input yang dapat tumbuh dengan `N`, WS-02 blocked sampai interface itu diamendemen. Sparse cross evidence boleh menyimpan canonical bytes exact per row di workspace karena satu row bounded; yang dilarang adalah akumulasi seluruh rows di heap.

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

### 3.1 Fase 0 — preflight non-consuming, binding, dan renewal

Sebelum scan:

1. acquire durable process lock migration dan exclusive workspace lock. Main database harus dibuka melalui durable open path production (`openDurableKasirDatabase`) atau caller harus membuktikan handle existing lewat `isDurableKasirDatabaseHandle`; workspace memakai lock sidecar exclusive terpisah dengan primitive lock SQLite/owner-token yang sama ketatnya. Selama process hidup keduanya dipertahankan sampai terminal state atau quarantine. Crash melepaskan OS/file handle, tetapi resume hanya boleh melanjutkan setelah lock re-acquire dan logical writer-stop continuity dibuktikan ulang;
2. validasi precondition lengkap dengan `consumeArtifact:false` pada window aktif;
3. hitung `preconditionEvidenceHash` deterministic yang nanti dikonsumsi final;
4. recompute/verify semantic snapshot live sesuai validator existing;
5. hitung `fraud_payment_input_digest` streaming sesuai section 2.2.2;
6. bangun `em6-input-inventory/v1`, `conversion_spec_hash`, dan ingest owner-correction artifact bila ada melalui parser streaming ke workspace;
7. validasi setiap `rowIdColumn` conversion non-null, unique, typed integer/text sesuai contract, dan memiliki ordering total untuk keyset pagination;
8. preflight disk free untuk workspace, archive, WAL/rollback final, dan checkpoint;
9. re-check writer inventory di bawah process lock: tidak ada writer lain, writer-stop continuity masih berlaku, dan serial integration evidence konsisten.

Binding dipisah tegas:

- `em6_data_binding_hash` berisi installation/content identity, schema/app/conversion-engine version, semantic snapshot checksum, fraud payment input digest, seluruh input evidence/content digests yang memengaruhi conversion termasuk owner-correction artifact content digest bila ada, conversion-spec hash, input inventory hash, algorithm labels, dan canonical database content identity. Ia **tidak** berisi execution window timestamps, artifact file locator, backup/drill timestamps, actor/process name, atau filesystem path.
- `em6_execution_binding_hash` berisi `preconditionEvidenceHash`, execution window id/start/end, backup/drill identifiers+timestamps, artifact byte hashes, actor/process/policy version, database file instance diagnostic, dan logical archive/workspace locator diagnostic. Ia membuktikan konteks eksekusi, bukan identity data.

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

### 3.2 Fase 1 — scan conversion row-major, evidence column-major

Scan conversion dilakukan sekali per table, bukan sekali per kolom, tetapi tetap merupakan **scan sempit conversion fields**. Ini penting untuk parity failure behavior: implementasi lama tidak membaca/men-hash full source row sebelum conversion scan bersih, sehingga desain baru juga tidak boleh memasukkan pekerjaan staging yang dapat throw/mengubah outcome saat conversion rejection ada.

- table order physical deterministic: `items`, `cash_sessions`, `receivable_reminder_outbox_items`, `movements`, `sale_documents`, `payment_allocations`;
- setiap table dibaca keyset pagination `ORDER BY rowIdColumn`, batch tetap;
- query hanya membaca row id, legacy conversion values, dan existing exact values yang dibutuhkan conversion specs;
- setiap row dievaluasi dengan conversion semantics yang sama untuk semua conversion columns table itu;
- cash sessions tetap memakai override report `mutable:false` seperti EM6 sekarang;
- evidence per conversion column ditulis normalized ke workspace.

Owner-correction ingestion terjadi sebelum conversion scan pertama dan tidak memakai map total. Parser streaming membaca envelope/artifact bytes bounded oleh budget artifact, memvalidasi satu correction pada satu waktu, men-write batch ke `owner_corrections` workspace dalam transaksi yang sama dengan checkpoint ingestion, lalu merilis referensi object. Validator WS-02 tidak mengembalikan `ReadonlyMap` total; ia mengembalikan count, artifact content hash, validation-rules version, dan workspace lookup accessor. Correction unknown/duplicate/wrong-item/tampered/unused/already-exact tetap migration gagal sesuai WS-01.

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
4. `owner_corrections` — correction sequence, canonical movement/item ids, corrected minor units, artifact byte hash, reconstruction evidence hash, validation state, dan small canonical correction row/proof reference. Index unik `movement_id` wajib. Lookup scan memakai index per key/batch, bukan heap map.
5. `group_projection` per logical table atau satu schema wide-equivalent, diisi hanya setelah conversion scan terbukti bersih:
   - typed outputs/source evidence untuk semua conversion fields satu business row;
   - `conversion_status`, `source_row_hash`, `exact_row_hash`;
   - validation inputs kecil seperti sale exact split values dan payment fraud amount.
6. `cross_evidence` — canonical sparse rejection object bytes, row type enum (`sale_exact_split` atau `payment_fraud_conflict` pada baseline), detection sequence, table/column/row key, phase, presence/schema version.
7. `column_summary` — counters, source hash, exact output hash, owner-corrected count pasca-WS-01, completed digest flags.
8. `archive_state` — chunk count, payload/file hashes, logical/artifact chain digests, manifest hash, sealed flag, chunking constants, reconciliation status.
9. `binding_events` — renewal/relocation/recovery/quarantine events append-only dengan sequence, reason, actor/process, old/new execution binding, dan timestamp.

Index minimum yang mengikat:

```sql
CREATE UNIQUE INDEX conversion_evidence_logical_idx
  ON conversion_evidence(column_ordinal, table_row_ordinal);
CREATE UNIQUE INDEX conversion_evidence_table_key_idx
  ON conversion_evidence(column_ordinal, row_kind, row_key);
CREATE UNIQUE INDEX owner_corrections_movement_idx
  ON owner_corrections(movement_id);
CREATE UNIQUE INDEX cross_evidence_seq_idx
  ON cross_evidence(cross_seq);
```

Logical iterator harus dapat memakai covering index `(column_ordinal, table_row_ordinal)`; bila row width membuat covering penuh tidak layak, desain implementation harus menyatakan exact index plus bounded primary-key lookup dan tetap membuktikan memory/ordering contract. Scan checkpoint per table memakai typed keyset index, bukan offset.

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

### 3.6 Fase 4 — archive replay seal, pre-final validation, final cheap transaction, dan recovery state machine

Archive harus sealed dan diverifikasi **sebelum** final transaction. Archive adalah authoritative row-level evidence setelah seal; workspace hanya scratch/recovery state dan diagnostic cross-check. Urutan seal mengikat:

1. scan/cross validation selesai dan column summaries final;
2. tulis seluruh chunk JSONL gzip dari logical evidence order dengan temp-write/fsync/atomic rename/checkpoint, tetapi jangan tulis manifest final dulu;
3. **archive replay gate wajib**: baca ulang seluruh chunks dari disk secara streaming, decompress gzip, parse setiap JSONL line, validasi row schema/type enum, sequence continuity, per-column ranges/counts, chunk boundaries, dan total counts;
4. selama replay yang sama, recompute report digest v1 memakai duplikasi logical rows persis seperti digest report: pass `columns[*].rows` berdasarkan per-column ranges dan pass top-level `rows` berdasarkan conversion+cross sequence. Digest hasil replay archive adalah report checksum authority;
5. workspace-derived checksum boleh dihitung sebagai diagnostic cross-check, tetapi mismatch apa pun fail closed/quarantine. Workspace tidak boleh menjadi authority yang mengesahkan archive;
6. tulis manifest final berisi report checksum hasil archive replay, logical/artifact chain digests, counts, binding, chunk descriptors, dan chunking constants;
7. verifikasi manifest small artifact, root hash, binding, algorithm labels, dan consistency terhadap chunk descriptors. Bila file sealed berubah setelah itu, reconciliation byte-for-byte wajib fail closed;
8. baru lakukan pre-final validation dan `applyMigrations`.

#### 3.6.0 Renewal setelah manifest seal

Chunk final yang sudah verified tidak boleh ditulis ulang pada renewal execution evidence. Namun manifest adalah small artifact yang boleh direvisi **hanya sebelum final transaction dimulai** melalui controlled renewal re-seal:

1. renewal protocol section 3.1 pass dan `renewal_event` ditulis di workspace;
2. semua chunk existing diverifikasi ulang terhadap hash/sequence/count/chains; row payload tidak berubah, sehingga archive replay digest tidak boleh berubah;
3. manifest baru dibentuk dengan `em6_data_binding_hash` yang sama, `currentExecutionBindingHash`/precondition evidence/window/backup/drill identifiers yang baru, initial execution binding tetap, dan `executionBindingEvents` append-only berisi event renewal;
4. `manifestHash` canonical baru dihitung dan file manifest diganti lewat temp-write/fsync/atomic rename; workspace `archive_state` menyimpan manifest revision dan hash baru dalam transaksi checkpoint yang sama;
5. bila salah satu verification/rename/checkpoint gagal, state menjadi quarantine atau recovery verify-then-adopt sesuai section 4.1.2; tidak ada mixed silent state.

Setelah final transaction dimulai, manifest dan execution binding menjadi immutable untuk migration itu. `manifest_hash` yang disimpan di DB adalah nilai `manifestHash` canonical final/current pada saat final commit. Renewal tidak mengubah report checksum, logical row chain, artifact byte chain, whole-payload hash, row counts, atau chunk descriptors.

Full semantic/fraud/content validation terakhir dilakukan **pre-final sebelum `BEGIN IMMEDIATE`**, setelah archive seal, sedekat mungkin dengan final transaction, dan di bawah writer-stop/process-lock continuity. Validation ini boleh memakai scan live/full yang mahal karena berada di luar write transaction. Hasilnya disimpan sebagai small validation token in-memory/session-scoped berisi data binding hash, precondition evidence hash, input inventory hash, validation timestamp, dan fencing epoch. Token tidak portable antar-proses; resume harus mengulang pre-final validation.

Di dalam `applyMigrations` final transaction hanya ada consumption dan cheap equality/state checks; full scan tidak boleh berada dalam write transaction:

1. verify cheap markers: `user_version` masih source version, workspace state `archive_sealed_pre_final`, validation token/fencing epoch cocok, `em6_data_binding_hash` dan `preconditionEvidenceHash` byte-equal dengan workspace/manifest, artifact references byte-equal, dan tidak ada consumption marker sebelumnya;
2. consume precondition artifact dengan audit marker sehingga consumption rollback bersama migration rollback;
3. attach/verify workspace sudah dilakukan sebelum transaction sesuai lifecycle section 3.3;
4. jalankan DDL EM6;
5. apply mutable conversions dengan SQL set-based atau batched iterator yang membaca typed outputs workspace;
6. insert staging rows dengan `INSERT ... SELECT` yang meng-join source rows ke `group_projection`; JavaScript tidak mematerialisasi rows;
7. jalankan staging coverage dan foreign-key validation yang sama;
8. insert report summary, column summaries, dan evidence metadata memakai counts/hashes hasil archive replay/manifest;
9. commit.

Jika owner menolak pemisahan freshness ini, desain/implementation harus berhenti dan merevisi klaim scaling secara eksplisit; tidak boleh diam-diam menaruh full semantic scan dalam final write transaction.

#### 3.6.1 Crash/recovery state machine

State legal minimum di workspace: `initialized`, `scanning`, `conversion_evaluated`, `staging_projection`, `archive_writing`, `archive_sealed_pre_final`, `final_committed`, `quarantined`. `final_committed` dan `quarantined` terminal. Transisi dicatat atomically bersama batch/checkpoint yang menyebabkannya.

Resume selalu dimulai dengan **recovery reconcile sebelum precondition artifact validation**:

1. baca `PRAGMA user_version` main database;
2. baca immutable report row `slice_id='em6'`, report metadata streaming, manifest/chain seal, artifact consumption audit marker, workspace binding/state/fencing, dan filesystem archive state;
3. verifikasi logical/artifact chain dan binding sesuai state yang diklaim;
4. baru pilih mode resume.

Decision table mengikat:

| observed state | action |
|---|---|
| `user_version=901`, immutable report+metadata valid, archive manifest/chain valid, consumption marker valid, data binding sama | masuk `final_committed`; jangan consume ulang artifact, jangan scan ulang, jangan DDL ulang; baca committed report/metadata dan kembalikan small success descriptor yang sama seperti response sukses |
| `user_version=901` tetapi report/metadata/archive/consumption/binding incomplete atau mismatch | fail closed ke `quarantined` dengan reason exact; tidak ada retry/destructive cleanup |
| `user_version<901`, tidak ada consumption marker, workspace `archive_sealed_pre_final` valid | lakukan pre-final validation ulang lalu resume final transaction memakai archive sealed |
| `user_version<901`, ada consumption marker | state impossible/corrupt karena consumption seharusnya rollback bersama transaction; quarantine |
| `user_version<901`, state scan/projection/archive lebih awal valid | resume dari checkpoint terakhir sesuai state; batch yang tidak committed diulang |
| workspace absent/corrupt atau binding mismatch | fail closed; operator harus memutuskan quarantine/discard manual |

Crash sebelum/di dalam final transaction: SQLite rollback membuat artifact consumption ikut rollback; resume mengulang final transaction setelah pre-final validation ulang. Crash setelah commit tetapi sebelum response/operator output masuk cabang `final_committed` di atas. Fault-injection test wajib mencakup kedua kasus tersebut secara terpisah.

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

Tidak ada envelope per line karena row object sendiri sudah canonical dan manifest memakai count/boundary. Untuk `jsonl-gzip-chunked-v1`, chunking constants fixed dan bukan operator-selectable: chunk ditutup sebelum row berikutnya bila menambah row itu akan melebihi **100.000 lines** atau **64 MiB uncompressed**, mana yang lebih dulu. Satu row yang sendiri lebih besar dari 64 MiB tetap menjadi satu-chunk row lalu chunk ditutup; ia tidak boleh dipotong karena chunk boundary bukan input digest. Constants ditulis di manifest dan `archive_state`; mengubahnya berarti workspace/archive format baru. Cross row global sequence adalah `conversion_row_count + cross_seq`, dengan `cross_seq` zero-based dalam detection order.

Setiap chunk ditulis ke temporary file, flush/fsync, rename atomic, lalu checkpoint workspace. Manifest ditulis terakhir dengan pola temp+rename yang sama. Artifact mismatch setelah seal harus fail closed, bukan ditimpa otomatis.

#### 4.1.1 Path/artifact-root portability contract

Archive locator adalah logical relative path dari artifact root dan bukan identity. Artifact root tidak masuk `em6_data_binding_hash`, report checksum, logical row chain, atau manifest content identity. Relative locator wajib dinormalisasi dengan kontrak berikut:

- Unicode NFC;
- forward slash `/` sebagai separator logical;
- tidak ada absolute drive (`C:`), UNC (`\\host`), root `/`, atau komponen `..`;
- tidak ada symlink escape dari artifact root;
- case policy: spelling case dinormalisasi NFC tetapi tidak di-fold; pada filesystem case-insensitive, dua locator yang berbeda hanya case dianggap collision dan ditolak;
- nama file chunk/manifest mengikuti format fixed pada manifest format version.

Database/archive locator yang tersimpan hanya diagnostic execution binding. Relokasi database/archive diperbolehkan melalui command `relocate-evidence`: command membaca manifest/chunks dari lokasi baru, verify byte-for-byte content/hash/data binding, lalu menulis relocation event append-only di workspace/evidence metadata diagnostic. Scan/resume tidak otomatis gagal hanya karena spelling path berubah; sebaliknya content/hash mismatch tetap fail closed. Desain ini explicitly memilih content-hash portability, bukan hard-pin path.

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

- format/algorithm labels, ordering label, chunking constants;
- installation/content binding: `em6_data_binding_hash`, input inventory hash, conversion spec hash;
- diagnostic execution binding: initial/current precondition evidence hash, initial/current window+backup/drill identifiers, execution binding events append-only, logical archive locator;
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
3. owner-correction artifact di-ingest streaming ke workspace; validator tidak mengembalikan `ReadonlyMap` total. Jika owner memberi hard bound numerik correction count di precondition, bound itu tetap ditulis dan diverifikasi, tetapi desain tidak bergantung pada bound implisit ukuran JSON;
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

- EM7 tetap hash-lock ke `report_hash`; tambahan descriptor archive hanya metadata reference, bukan artifact single-use dan bukan payload besar.
- EM10/migration report archive boleh menyimpan descriptor/hash/count/bytes external row evidence, bukan embedded rows. Ini konsisten dengan ADR 0026 bahwa artifact root kecil adalah commitment, sedangkan backup byte-level tetap evidence utama.
- Protected backup/migration artifact packaging harus memastikan `manifest.json` dan semua chunks ikut tersalin byte-identical. Verification package harus gagal bila chunk hilang meskipun manifest hash cocok.
- Hash chain membuktikan bytes tidak berubah; ia tidak membuktikan conversion semantics benar. Correctness semantik tetap dibuktikan oleh golden vector, differential tests, semantic recalculation, dan rehearsal. Ini selaras dengan temuan adversarial R21 bahwa signature/hash tidak menggantikan kebenaran semantik.

### 6.4 Runtime API compatibility contract

Perubahan return/error shape adalah breaking API internal yang disengaja dan harus di-versioning, bukan ditemukan implementer di tengah refactor. Consumer HEAD yang harus diupdate adalah production migration orchestrator, operator entrypoint/CLI, scale harness, canonical small-fixture harness, chain integration helper/tests, dan verifier/reporting callers.

Kontrak baru:

```ts
interface ExactMoneyEm6RunResult {
  readonly resultFormatVersion: 1;
  readonly status: 'pass' | 'failed_closed';
  readonly recoveryState: 'new' | 'resumed' | 'final_committed';
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly reportHash: string;
  readonly preconditionEvidenceHash: string;
  readonly dataBindingHash: string;
  readonly executionBindingHash: string;
  readonly rejectedRows: number;
  readonly conversionRowCount: number;
  readonly crossRowCount: number;
  readonly totalRowCount: number;
  readonly stagingCounts: Record<string, { readonly sourceRows: number; readonly stagingRows: number }>;
  readonly columns: readonly ExactMoneyEm6ColumnSummary[]; // tanpa rows
  readonly archive: ExactMoneyEm6EvidenceArchiveDescriptor | null;
  readonly workspace?: ExactMoneyEm6WorkspaceDiagnosticDescriptor;
}
```

`ExactMoneyEm6ColumnSummary` memuat counters/hash per kolom tetapi tidak pernah `rows`. `executionBindingHash` pada result adalah current/final execution binding hash yang dipakai final commit atau failure evidence; initial/renewal history tetap dapat dibaca dari manifest/binding events. Archive descriptor memuat logical/artifact chain, manifest hash, whole-payload hash, counts, byte totals, chunk count, algorithm labels, dan logical relative locator. Pada success maupun conversion/cross failure yang sudah menulis evidence archive, `archive` non-null. Pada failure preflight/binding sebelum evidence archive ada, `archive` harus explicit `null`, bukan absent ambiguity. Workspace descriptor hanya diagnostic dan tidak wajib ada pada response production final.

`runExactMoneyEm6Migration` mengembalikan `ExactMoneyEm6RunResult` kecil. `reportHash` adalah nilai yang sama dengan legacy report `checksum`/immutable `exact_money_migration_reports.report_hash`. Tidak ada `rows` pada success result maupun failure error. `ExactMoneyEm6MigrationError` diganti/di-versioning menjadi error dengan `summary: ExactMoneyEm6RunResult` (atau subset failure descriptor yang sama) plus accessor streaming; field lama `error.report.rows` sengaja dihapus. State `quarantined` tidak dikembalikan sebagai result sukses/gagal biasa; ia memakai error quarantine terpisah berisi reason, binding/state hashes, dan recovery descriptor kecil. Accessor resmi minimal:

- `openEm6EvidenceRows(descriptor)` — `AsyncIterable` streaming seluruh rows dalam logical sequence;
- `openEm6ColumnRows(descriptor, table, column)` — `AsyncIterable` streaming per column range;
- `openEm6RejectedRows(descriptor)` — `AsyncIterable` streaming conversion/cross rejected rows;
- `readEm6EvidenceManifest(descriptor)` — promise atas small manifest object yang sudah diverifikasi.

Accessor tidak boleh materialisasi total rows, harus memverifikasi hash/sequence incrementally sesuai manifest, dan harus fail closed pada truncation/corruption. Caller production boleh mensequentialkan consumption; tidak ada requirement random-access semua rows di heap.

Untuk golden/small fixture tests, helper test-only boleh mematerialkan logical report lama dengan hard cap eksplisit (misalnya ≤100k rows) lalu membandingkan checksum baseline. Helper itu tidak boleh dipakai production runtime/scale harness. Scale harness memakai `totalRowCount`, `conversionRowCount`, dan `crossRowCount`, bukan `report.rows.length`.

`resultFormatVersion` harus dicek caller. Unknown version/format/algorithm fail closed. Dokumen operator harus menyebut bahwa digest report tidak berubah, tetapi runtime transport shape berubah dari report object besar menjadi descriptor+accessor streaming.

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
- window expiry diikuti renewal valid dengan data binding unchanged harus resume; renewal setelah data change harus quarantine;
- dua invocation workspace dengan binding sama tidak dapat menulis bersamaan; lock loss/fencing mismatch quarantine;
- ATTACH lifecycle failure harus terjadi sebelum final transaction dan tidak meninggalkan consumption marker.

### 7.3 Resume/fault-injection

Gunakan batch/chunk kecil agar banyak boundary tercakup tanpa data besar:

- kill mid-scan sebelum commit batch → batch diulang;
- kill setelah batch commit → tidak ada duplicate/gap;
- kill mid-cross validation, mid-archive chunk, sebelum manifest seal;
- kill sebelum final transaction, selama final transaction, dan **setelah successful commit tetapi sebelum client response/operator output**;
- crash setelah chunk rename sebelum checkpoint, setelah manifest rename sebelum `archive_state`, dan sealed files without DB metadata; recovery harus verify-then-adopt atau quarantine, never overwrite silent;
- resume dua kali berturut-turut menghasilkan report checksum sama;
- post-commit resume masuk `final_committed`, tidak scan/consume/DDL ulang, dan mengembalikan descriptor kecil yang sama;
- artifact single-use tidak consumed pada failure pre-final.

### 7.4 Scale/memory

1. CI/regression routine: synthetic kecil dengan chunk size sangat kecil + existing EM6/EM7/EM8/EM9/EM10 chain tests.
2. Scale harness ops: 100k, 250k, 500k, dan 1M sales. 500k adalah regression minimum karena di situlah fatal OOM terjadi; 1M adalah headroom menuju 2,9M.
3. Jalankan memory acceptance dengan `--max-old-space-size=512`; catat `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, `rss` per phase, throughput, disk workspace/archive/WAL, max canonical row bytes, SQLite cache/temp posture, dan peak ratio 1M/500k.
4. Ukur final transaction/lock/WAL eksplisit: final write-lock duration, semantic/fraud revalidation time outside transaction, cheap in-transaction validation time, WAL bytes, checkpoint time, `INSERT ... SELECT` time per staging table, rollback time on forced failure, commit-to-response gap, dan maximum artifact/window slack.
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
6. **WS-01 dependency.** Owner-correction semantics dapat mengubah row report shape/counts. Implementasi WS-02 harus memakai baseline pasca-WS-01 atau owner harus explicitly authorize sequencing lain.
7. **Archive loss.** Karena rows tidak embedded di DB, kehilangan chunks menurunkan verifiability evidence. Packaging/backup artifact adalah control wajib.

### Acceptance criteria implementasi

Lane implementasi hanya selesai bila semua benar:

- golden checksum byte-exact untuk logical fixture sama;
- 100k/250k/500k/1M complete tanpa `RangeError` atau heap OOM;
- memory bounded acceptance pass pada budget heap/RSS yang ditetapkan, termasuk adversarial cross/owner-correction fixtures;
- kill/resume matrix pass tanpa duplicate/gap, tanpa artifact consumption prematur, dan dengan post-commit/pre-response recovery `final_committed`;
- archive replay membuktikan rows dapat direkonstruksi menjadi report checksum yang sama sebelum seal/final; negative corruption/order tests pass;
- logical row chain dan artifact byte chain diverifikasi terpisah;
- execution-window renewal dengan unchanged data binding pass; renewal after data change quarantine;
- workspace concurrency/lock/fencing dan ATTACH lifecycle tests pass;
- runtime API result/error kecil diverifikasi tidak memuat rows dan seluruh consumer yang terdaftar sudah migrasi;
- EM7 tetap menerima valid EM6 dan menolak metadata/algorithm invalid;
- verifier tidak lagi monolithic dan legacy absence discriminator eksplisit;
- final transaction artifact consumption rollback terbukti atomic;
- final write-lock, pre-final validation, WAL bytes, checkpoint, insert-select, rollback, dan window slack measured;
- disk/memory/time scaling artifacts disimpan di `ops/`;
- `npm run verify` hijau;
- ringkasan final menyatakan EM6-only: production migration chain belum terbukti feasible karena EM7+ masih memerlukan measurement/redesign downstream;
- owner gate Patrick tetap sebelum merge/cutover.

Desain ini tidak memberi GO production migration. Ia hanya mendefinisikan perbaikan blocker WS-02. Production GO tetap membutuhkan WS-01, archive-cutoff/bridge atau fallback full-migration decision, rehearsal production-copy, regenerated runbook, dan owner decision sesuai program R2.
