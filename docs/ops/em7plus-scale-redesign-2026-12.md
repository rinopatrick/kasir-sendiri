# Redesain scale contract EM7–EM10 setelah EM6 streaming

Tanggal: 2026-12
Status: **contract evaluation/redesign docs-only; bukan implementation-ready; implementation freeze tetap tertutup; bukan production GO**
Baseline evaluasi: commit `19e701389505431dac3f1c26b406c074feaa3093`
Lane dispatch contract: `lane-prompts/post-migration/23-em7plus-scale-redesign.md`
Contract review pendamping: `docs/reviews/em7plus-scale-contract-r1-2026-12.md`
Cross-design authority: `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`

Dokumen ini hanya mengevaluasi dan merancang kontrak. Ia tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`; tidak membuka freeze implementation; tidak memutuskan owner gate; tidak menyatakan desain siap implementasi sebelum owner ratification; dan tidak menyatakan production migration boleh GO.

## 0. Ringkasan untuk owner dalam bahasa sederhana

Bukti terakhir menunjukkan EM6 lama tidak sanggup memproses data sebesar data toko. EM6 sekarang sudah punya desain perbaikan streaming, tetapi itu hanya memperbaiki pintu pertama. Sesudah EM6 masih ada empat tahap besar: EM7 membangun ulang bukti exact, EM8 memindahkan policy kredit, EM9 mengaktifkan authority exact, dan EM10 membuang kolom/tabel legacy.

Evaluasi source pada baseline ini menunjukkan EM7–EM10 masih memakai pola lama yang sama: membaca seluruh tabel ke memory, membuat array/hash besar di JavaScript, lalu membungkus validasi dan rebuild dalam satu transaction SQLite panjang. Pada fixture kecil pola itu tampak cepat. Pada skala produksi pola itu dapat berhenti karena memory habis, string terlalu besar, disk/WAL mengembang, atau write-lock terlalu lama. Karena EM6 lama gagal duluan, EM7–EM10 bahkan belum punya measurement valid pada 100k–1M sales.

Kontrak yang direkomendasikan di dokumen ini adalah:

1. semua tahap EM7–EM10 harus streaming/chunked/resumable seperti EM6, bukan monolithic;
2. database hasil migration diperlakukan sebagai **derived artifact non-authoritative** sampai seluruh verifikasi dan seal selesai;
3. pekerjaan berat dilakukan pada fase persiapan yang bisa di-resume; commit final hanya marker/binding/report yang sudah diverifikasi;
4. chain harus tahu apakah ia berjalan pada mode copy-forward archive-cutoff atau fallback full migration;
5. measurement 100k/250k/500k/1M plus production-copy rehearsal wajib ada sebelum owner bahkan diminta menetapkan threshold final-lock/WAL/downtime;
6. sukses EM6-only tetap bukan sukses production migration.

Dokumen ini tidak memilih angka threshold produksi. Itu tetap keputusan owner setelah measurement dan rehearsal.

## 1. Authority, precedence, dan non-claims

Authority yang dipakai:

1. owner decisions tertulis Patrick bila nanti ada;
2. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` sebagai cross-design authority;
3. program R2 dan dokumen desain WS-01/WS-02/WS-03 yang dirujuk;
4. lane prompt hanya dispatch contract, bukan semantic authority.

Bila dokumen ini tampak konflik dengan cross-design authority, dokumen ini kalah dan konflik harus diamendemen eksplisit sebelum implementation. Temporal lexicon mengikuti canon: `E0` adalah economic cutoff UTC integer microseconds; `B0` adalah business-date ordinal. Varian spelling legacy tidak dipakai untuk artifact baru.

Dokumen ini sengaja tidak:

- mengimplementasikan EM7–EM10 streaming;
- memutuskan copy-forward vs fallback full migration;
- memutuskan production evidence cadence untuk owner; EM7P-SUP-02 hanya mendefinisikan schema/cadence candidates dan measurement binding;
- meratifikasi schema/version/artifact algorithm sebagai final production authority; EM7P-SUP-02/03/04/07A hanya design contract candidates;
- memutuskan numeric threshold production;
- memutuskan operational cutover/rollback policy;
- memberi production GO.

## 2. Inventory exact-money chain current

### 2.1 Production orchestrator current

`src/db/exact-money-production-migration.ts` adalah orchestrator production CLI frozen saat ini. Union step exact:

```text
em6-migrate
em7-migrate
em8-migrate
em9-control-ddl
em9-activate
em10-control-ddl
em10-retire
```

Evidence generation dilakukan oleh CLI terpisah `exact-money-operator-entrypoint.ts`. Runbook historis menyusun dua belas langkah:

```text
evidence-em6  -> em6-migrate
evidence-em7  -> em7-migrate
evidence-em8  -> em8-migrate
em9-control-ddl
evidence-em9  -> em9-activate
em10-control-ddl
evidence-em10 -> em10-retire
```

Karakter binding current yang harus dipertahankan atau diamendemen eksplisit, tidak boleh dihapus diam-diam:

- artifact root berbeda per evidence slice;
- artifact immutable/no-overwrite;
- semantic snapshot memakai streaming hash-chain formatVersion 2;
- export/archive EM8/EM10 memakai streaming row-digest ADR 0026;
- serial integration identity adalah owner actor + installation + execution window;
- control DDL memakai predecessor evidence package, bukan artifact root baru yang tidak terikat;
- migration steps mengikat `--predecessor-hash` ke durable report hash;
- trusted evidence signing fingerprint dibaca dari custody eksternal owner;
- consumption artifact terikat final migration transaction;
- evidence CLI dan migration CLI sengaja dua invocation berbeda.

### 2.2 Stage inventory dan scale sensitivity

| stage | schema/input | fungsi | data dominant | scale sensitivity |
|---|---|---|---|---|
| evidence-em6 | schema 25 | quiet observation, backup, restore drill, semantic snapshot, artifact seal | seluruh database + backup | linear scan/copy; quiet floor fixed |
| EM6 | 25→901 | additive exact schema, conversion scan, staging exact, artifact consumption | semua convertible columns/cross evidence | **sangat tinggi**; WS-02 streaming P0 |
| evidence-em7 | schema 901 | evidence package baru pada state pasca-EM6 | seluruh database termasuk staging/exact columns | linear scan/copy; quiet floor fixed |
| EM7 | 901→902 | rebuild `movements`, `sale_documents`, `payment_allocations`, `cash_sessions` menjadi immutable exact evidence | movements, sale docs, payment allocations, cash sessions, staging EM6 | **sangat tinggi** |
| evidence-em8 | schema 902 | evidence package baru + export credit/policy artifacts | database + credit tables | database linear; credit usually smaller tetapi unbounded |
| EM8 | 902→903 | rebuild customer credit/policy/approval tables dan owner-certified digit preservation | credit policies, evaluations, approvals, mappings/transitions | medium-high; unbounded evaluations/approvals |
| EM9 control DDL | 903→904 dormant | membuat control objects cutover | control metadata saja | low data volume |
| evidence-em9 | schema 904 dormant | drill bundle + evidence package activation | database + drill evidence | linear scan/copy; quiet floor fixed |
| EM9 activation | 904→904 active | readiness validation, activation report/state | scan readiness atas core exact tables | scan linear; mutation kecil |
| EM10 control DDL | 904→905 dormant | membuat retirement control objects | control metadata saja | low data volume |
| evidence-em10 | schema 905 dormant | audit/report archive + evidence package retirement | database + audit/report tables | linear scan/copy; quiet floor fixed |
| EM10 retirement | 905→905 retired | copy exact rows, replace/drop legacy compatibility objects, final invariant/report | items, cash sessions, sale docs, payments, movements, reminders, stock projection | **sangat tinggi** |

### 2.3 Artifact inventory yang menjadi dependency chain

Core artifact package current:

- `semantic_snapshot`;
- `maintenance_window_attestation`;
- `stopped_process_list`;
- `two_process_writer_rehearsal`;
- `continuity_procedure`;
- `owner_downtime_acceptance`;
- `serial_integration_lock`;
- `sale_split_owner_corrections` bila ada;
- `movement_cost_owner_corrections` bila WS-01 artifact ada.

Artifact tambahan per slice:

| slice | artifact tambahan current |
|---|---|
| EM7 | `sale_split_owner_corrections` bila ambiguous split dikoreksi owner |
| EM8 | `active_policy_rules_export`, `pending_approvals_export`, `customer_credit_export_review`, `customer_credit_digit_preservation_certification` |
| EM9 | `drill_evidence_bundle` |
| EM10 | `owner_read_retirement_approval`, `no_supported_consumer_evidence`, `audit_export_archive`, `migration_report_archive`, `strict_static_guard_evidence` |

EM8/EM10 export artifacts sudah memakai contract `streaming-row-digest`: artifact root kecil berupa commitment count/hash/bytes, bukan embedded rows. Kontrak downstream tidak boleh mengembalikan embedded rows besar ke artifact root.

## 3. Data sizes dan dependency evidence

### 3.1 Measured fixture shape existing

Dari `docs/reviews/migration-scaling-curve-2026-12.md`:

| fixture | database | movements | payment allocations | journal lines | current EM6 result |
|---|---:|---:|---:|---:|---|
| 100k sales | 296,6 MiB | 173.895 | ±100.000 | 523.793 | deterministic `RangeError: Invalid string length` |
| 250k sales | 711,5 MiB | 385.575 | ±250.000 | ±1,31 juta | deterministic `RangeError: Invalid string length` |
| 500k sales | 1.401,5 MiB | 739.973 | ±500.000 | 2.495.949 | fatal heap OOM / exit 134 |

Ratio floor dari `CF-SCALE-PROD-1` yang harus dipakai harness downstream:

| dimension | ratio floor |
|---|---:|
| movements/sale | 1,73895 |
| payment allocations/sale | 1,0 |
| journal entries/sale | 1,05153 |
| journal lines/sale | 5,23793 |
| core rows/sale | 10,02841 |

Produksi owner disebut sekitar 2,9 juta sales. Dengan ratio floor, full-history shape berada pada orde:

- ±5,04 juta movements;
- ±2,9 juta payment allocations;
- ±15,19 juta journal lines;
- ±29,08 juta core rows.

Angka itu extrapolation shape, bukan histogram production. Copy-forward preflight lama menyebut source sekitar ±8,1 GiB, tetapi itu juga bukan budget. Untuk EM6 full migration, desain WS-02 memodelkan sekitar 31,8 juta conversion evidence rows dan 9,5–25,4 GB uncompressed canonical JSONL sebelum gzip/workspace/staging/WAL. EM7–EM10 menambah copy/verification/shadow artifacts di atas itu; karena itu disk preflight tidak boleh memakai final file size saja.

### 3.2 Hot-window copy-forward bukan jaminan kecil

Cutoff provisional 14 hari pada envelope tinggi masih dapat berarti sekitar ±56k sale documents dan ±562k core rows. Closure inflation dapat menarik lineage jauh melampaui hot rows. Karena itu archive-cutoff mengurangi volume tetapi tidak menghapus kebutuhan streaming/chunking/resume.

### 3.3 Dependency per stage

EM7 bergantung pada:

- report hash EM6 durable dan structural committed evidence archive sesuai R3-14;
- staging tables EM6;
- owner corrections yang streaming/count/hash/accessor-capable;
- payment channel/policy metadata;
- movements/sales/payments/cash sessions input;
- fraud/payment allocation/cross evidence yang dapat tumbuh `O(N)`;
- pada mode copy-forward: boundary manifest, baseline artifact, row-partition manifest, lineage companion, movement ordinal manifest, dan sealed target manifest.

EM8 bergantung pada:

- report hash EM7 durable;
- credit/policy/approval source tables;
- owner-reviewed exports dan digit-preservation certification;
- mapping file dan approval transition file;
- customer digit/identity preservation exact.

EM9 bergantung pada:

- report hash EM8 durable;
- control DDL dormant yang benar;
- drill evidence bundle current;
- readiness atas exact storage pada movements/sales/payments/cash/items/reminders;
- continuity proof dan operational writer boundary.

EM10 bergantung pada:

- activation report hash EM9 durable;
- owner retirement approval dan no-supported-consumer evidence;
- audit/migration report archive;
- strict static guard evidence;
- exact rows pada tables yang akan diretire;
- downstream consumers copy-forward/federated yang masih mungkin membutuhkan staging/lineage evidence.

## 4. Failure modes monolithic current

### 4.1 EM7 — rebuild evidence monolithic

Source baseline: `src/db/exact-money-em7-migration.ts`.

Failure modes exact:

1. `selectRows` memakai `.all()` untuk query rows (line ±78). Helper ini dipakai staging validation sehingga seluruh result set dimaterialkan ke array JavaScript.
2. `validateMovementStaging`, `validateSaleStaging`, `validatePaymentStaging`, dan `validateCashSessionStaging` (line ±174/242/300/323) membaca seluruh rows sumber/staging dan membangun `rows[]` serta hash arrays di memory.
3. `buildRebuildPlan` (line ±359) menggabungkan seluruh table rows ke satu plan object. Ini kelas failure yang sama dengan EM6 monolithic meskipun payloadnya bukan canonical report string.
4. `rebuildTables` (line ±562) melakukan rebuild dari plan in-memory.
5. `invariantViolations` (line ±671) menjalankan validasi setelah rebuild dalam proses yang sama; drawer reconciliation berpotensi query per closed session bila tidak di-set-based-kan.
6. `applyEm7` (line ±739) membungkus validasi, rebuild, invariant, report, artifact consumption, dan schema transition dalam satu migration transaction. Crash membuang seluruh progress; tidak ada resume selain mengulang.
7. Karena final transaction mengerjakan copy/rebuild linear, write-lock dan WAL tumbuh dengan data. Tidak ada measurement 100k+ yang valid.

Kesimpulan evaluasi: pass fixture kecil tidak evidence. EM7 harus dianggap **unproven dan tidak production-scale-safe** pada baseline.

### 4.2 EM8 — volume lebih kecil tetapi kontrak tetap unbounded

Source baseline: `src/db/exact-money-credit-policy-migration.ts`.

Failure modes exact:

1. `readCreditTable` (line ±213) memakai full materialization untuk empat credit tables.
2. `rebuildCreditTables` (line ±336) membaca snapshots rows dari memory.
3. Mapping/transition inputs dibaca sebagai JSON array penuh oleh production orchestrator.
4. Rebuild/validation/report masih berada dalam migration transaction besar.

EM8 tidak boleh dibenarkan hanya karena jumlah row umumnya lebih kecil. `customer_credit_evaluations`, approval lineage, dan transition history dapat tumbuh. Artifact export sudah streaming-row-digest, tetapi migration rebuild belum streaming/resumable.

### 4.3 EM9 — mutation kecil tetapi readiness scan masuk write transaction

Source baseline: `src/db/exact-money-em9-cutover.ts`.

`validateExactStorageReadiness` (line ±74) melakukan readiness scans/aggregates atas exact columns. `BEGIN IMMEDIATE` activation dimulai di line ±166 sebelum precondition validation selesai. Ini berarti scan linear dapat berjalan sambil write-lock dipegang. Memory failure lebih kecil daripada EM7/EM10 karena aggregate rows tidak selalu dimaterialkan, tetapi final-lock risk tetap nyata.

Control-plane EM9 tidak butuh chunked row copy, tetapi kontrak harus memindahkan semantic readiness scan ke pre-final validation dan menyisakan token/binding equality plus state/report writes di activation transaction.

### 4.4 EM10 — retirement paling berbahaya setelah EM7

Source baseline: `src/db/exact-money-em10-retirement.ts`.

Failure modes exact:

1. `snapshot` (line ±344) mematerialkan seluruh rows exact untuk setiap table.
2. `copyExactRows` (line ±432) insert dari snapshots in-memory.
3. `tableHash` arrays menampung hash seluruh rows.
4. `replaceTables` (line ±442) drop/rebuild/recreate objek dalam flow yang sama.
5. `applyRetirement` (line ±510) menjalankan snapshot/copy/replace/invariant/report dalam satu transaction besar.
6. `PRAGMA foreign_keys = OFF` dipakai di sekitar rebuild (line ±574), sehingga correctness sangat bergantung pada pre/post verification yang sekarang juga monolithic.
7. Stock projection rebuild memakai `SUM(qty_scaled) / 1000000.0` (line ±455). Audit harus membuktikan projection ini hanya compatibility projection dan bukan exact authority; bila masih ada consumer yang memperlakukannya sebagai exact authority, itu correctness finding terpisah.
8. Tidak ada resume. Crash sebelum commit mengulang dari nol; crash di window DDL bergantung rollback transaction monolithic; tidak ada migration-state machine.
9. Disk/WAL worst case berlipat karena exact rows dibaca, disalin, lalu object lama diganti dalam transaction yang sama.

Kesimpulan evaluasi: EM10 current adalah blocker production-scale independen, bukan detail cleanup.

### 4.5 Orchestrator dan evidence cadence

Orchestrator current aman secara binding small-fixture, tetapi arsitekturnya monolithic-chain/in-place:

- tidak ada stage prepare/finalize split;
- tidak ada workspace/resume state per stage;
- operator harus menyambung predecessor hash manual melalui CLI args;
- evidence generation diulang lima kali, masing-masing dengan quiet observation floor ±120 detik;
- total floor quiet saja ±10 menit sebelum scan/backup/restore/drill aktual;
- semua mutation diarahkan ke satu database path seolah production migration adalah in-place chain.

ADR 0025/0026 sudah menutup canonical serializer/export object-size blockers historis. Yang belum tertutup adalah cadence evidence dan stage rebuild architecture. Desain EM7+ tidak boleh diam-diam mengurangi evidence requirement; perubahan cadence harus menjadi owner-approved algorithm/artifact versioning decision.

## 5. Target architecture contract EM7+

Kontrak berikut adalah design contract candidates yang harus diratifikasi owner sebelum implementation freeze dibuka. Untuk topik yang sudah diamendemen, machine authority design-level berada pada artifacts EM7P-SUP-01/02/03/04/07A yang dirujuk; authority tersebut bukan owner ratification dan bukan final production authority.

### 5.1 Prinsip non-negotiable

1. **Derived artifact posture.** Database target migration adalah derived non-authoritative artifact sampai seluruh stage, verification, final backup, dan seal selesai. Partial target tidak pernah eligible hanya karena file SQLite ada.
2. **Prepare/commit split.** Scan, validation, shadow rebuild, hash, archive write, dan verification terjadi pada fase prepare yang checkpointed/resumable. Final commit hanya consistency token, artifact consumption bila memang harus atomic, report/metadata, schema/state marker, dan publish/seal marker.
3. **Streaming/keyset access.** Semua scan unbounded memakai iterator/keyset/streaming SQL. Tidak ada `.all()` tak terbatas, array total rows, `flatMap` rows, `Map` sebesar evidence, atau monolithic canonical string pada path production.
4. **Heap bounded; disk linear.** JavaScript heap harus bounded oleh batch/config, bukan total rows. Disk/workspace/archive boleh linear dan wajib diukur.
5. **Workspace sidecar.** Checkpoint, validation outcomes, sparse violations, owner-correction lookup, batch manifests, dan sequence allocation disimpan dalam SQLite workspace migration-only. Workspace bukan runtime overlay dan bukan post-commit trust anchor.
6. **Deterministic ordering.** Semua row processing memakai logical ordering explicit per table/key type. Batch size tidak boleh mengubah digest/result.
7. **Row type preservation.** INTEGER/TEXT/REAL/BLOB/NULL SQLite storage classes dan canonical identifier spellings dipertahankan. Tidak ada numeric coercion silent.
8. **Evidence external/chunked.** Row-level evidence besar ditulis sebagai chunked archive dengan manifest hash-chain. Database report tetap anchor kecil; artifact root tidak memuat rows embedded besar.
9. **Independent verifier streaming.** Verification tidak boleh membaca seluruh evidence ke memory. Sampling hanya debugging; gate production adalah full verification untuk scope yang dinyatakan.
10. **Mode explicit.** Setiap run mencatat `copyforward_archive_cutoff` atau `full_migration_fallback`. Tidak ada implicit mixed mode.
11. **Boundary-aware.** Pada mode copy-forward, invariant full-table lama diganti selection-aware/baseline-aware invariant. Tidak boleh menganggap archive-only rows hilang sebagai corruption.
12. **Numeric production thresholds tetap owner gate.** Measurement wajib lengkap, tetapi angka accepted/final-lock/WAL/downtime hanya owner yang menetapkan sesuai XG-07 dan gate program.

### 5.2 Model fisik shadow-target/blue-green — authority EM7P-SUP-01

Production-scale design-authoritative path adalah **shadow-target/blue-green derived artifact** sesuai machine contract `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md` (`em7p-sup01-shadow-target-architecture.v1`). Section ini hanya ringkasan non-authoritative; file amendment itu adalah authority tunggal untuk state machine, placement shadow rows, open barrier, compatibility commitments, dan failure rules.

Konsekuensi operasional yang tetap normatif di dokumen ini:

1. input production atau copy-forward target dibuka read-only/immutable snapshot;
2. exact migration target dibangun sebagai file/artifact turunan yang belum authoritative;
3. shadow objects/rows berada di derived target file, tidak pernah di source;
4. partial target tidak pernah menjadi operational database;
5. artifact pair `(target sqlite + external evidence manifest)` harus sealed sebelum operational cutover;
6. activation blue/green adalah owner-gated operational cutover di luar migration write transaction;
7. rollback pre-cutover adalah discard/quarantine derived artifact, bukan reverse SQL; rollback post-cutover tetap restore/continuity lane owner-approved.

Direct in-place production mutation bukan path equivalent. Bila owner ingin mempertahankan in-place fallback, implementation harus membuktikan prebuild/shadow/final-lock strategy terpisah dan owner harus menilai measurement-nya. Dokumen ini tidak melarang penelitian itu, tetapi tidak boleh dianggap equivalent tanpa evidence.

### 5.3 Common workspace/evidence artifacts — authority EM7P-SUP-03

Machine authority untuk artifact/format names, versioned registry matrix, canonical artifact rows, producer/consumer, cardinality/ordering, digest binding, archive equations, invariant equation matrix, dan enrollment mechanics adalah `docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md` (`em7p-sup03-artifact-format-registry.v1`). Section ini hanya ringkasan non-authoritative; tidak ada proposal terpisah di dokumen ini yang boleh dibaca sebagai authority kedua.

Artifact family minimum meliputi input inventory, execution contract, workspace descriptor, stage archive rows/chunks/manifest, chain evidence manifest, evidence cadence, orchestrator result, scale measurement, schema inventory, publication plan, runtime writer inventory, migration-state cleanup evidence, validation transcript, dan canonicalization suite. Matrix enrollment-ready tersebut sengaja tetap `deferred-out-of-scope` sampai registry revision/owner-ratified revalidation aktual; artifact ini tidak mengklaim enrollment sudah terjadi.

Artifact ini additive terhadap artifact owner/current. Ia tidak menggantikan semantic snapshot, serial lock, drill bundle, export digest, atau migration reports kecuali owner meratifikasi versioning baru.

### 5.4 Common state machine

State exact dapat disesuaikan per slice, tetapi vocabulary minimum harus konsisten:

```text
initialized
input_inventory_sealed
scanning
scan_complete
validation_failed_evidence_sealed
shadow_building
shadow_build_complete
verification_failed_evidence_sealed
archive_sealed
prefinal_validated
final_ready
final_committed
evidence_exported
sealed
preflight_failed
aborted_preseal
quarantined
```

Rules:

- crash sebelum `final_committed` => resume dari checkpoint terakhir setelah input/binding/writer-stop continuity diverifikasi ulang;
- terminal validation/verification failure => evidence diagnostic immutable, tidak ditimpa; retry memerlukan input/data-binding evaluation explicit;
- crash sesudah `final_committed` tetapi sebelum response => recovery response harus `final_committed`, bukan no-op/failure;
- workspace corrupt/absent sebelum commit => fail closed; sesudah committed evidence valid => diagnostic saja;
- inconsistent immutable report/manifest/binding/consumption marker => `quarantined`, tidak auto-repair;
- partial derived target tidak pernah menjadi operational database.

### 5.5 Query/index/memory contract

Implementation wajib mendeklarasikan access-path matrix untuk setiap scan/join/aggregate unbounded:

- keyset/range ordering dan index yang menopangnya;
- apakah query memakai temp B-tree/sort;
- rows examined estimate dan EXPLAIN regression;
- cursor lifetime dan batch commit boundary;
- SQLite `cache_size`, `temp_store`, `mmap_size`, busy timeout;
- native temp bytes measurement.

Baseline memory posture mengikuti WS-02 sebagai harness input awal:

- `--max-old-space-size=512` untuk acceptance scale;
- `cache_size=-65536` sekitar 64 MiB per SQLite connection;
- `temp_store=FILE`;
- `mmap_size=0`;
- peak RSS ceiling yang ditulis sebelum run: default desain 1 GiB untuk scan/archive/verifier-only process dan 2 GiB untuk process yang menjalankan final transaction;
- indicator boundedness awal: peak ratio 1M/500k ≤ 1,25 pada environment sama.

Ini adalah **design measurement budget**, bukan owner-approved production threshold. Pelanggaran memicu root-cause atau owner amendment sebelum rerun; tidak boleh retroactive justification.

### 5.6 Schema inventory/publication strategy — authority EM7P-SUP-04

Machine authority untuk schema inventory artifact, publication plan, schema version mapping 901–905, shadow object naming/placement, index build timing, publication ordering, crash matrix, exact stock authority, dan runtime writer inventory adalah `docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md` (`em7p-sup04-schema-publication-strategy.v1`). Section ini hanya ringkasan non-authoritative.

Konsekuensi normatif: replaced source tables tidak menjadi active objects besar pada derived target; rows ditransformasi ke registered shadow tables selama prepare. Index linear dibangun pada shadow tables sebelum seal dengan final logical index names. Publication transaction hanya metadata-only rename/trigger/view/marker/report/journal steps. Runtime complete sqlite_schema inventory tetap evidence measured wajib; design inventory migration-controlled tidak pernah menggantikannya.

### 5.7 Workspace/fencing/resume dan EM6 staging lifecycle — authority EM7P-SUP-07A

Machine authority untuk workspace identity, input/execution binding hash, fence token, resume rules, cross-stage handoff, EM6 staging/lineage lifecycle, consumer matrix, cleanup evidence schema, dan drop-timing constraints adalah `docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md` (`em7p-sup07a-em6-staging-lineage-lifecycle.v1`). Section ini hanya ringkasan non-authoritative.

Workspace adalah per-stage sidecar, bukan runtime overlay dan bukan cross-stage authority. Resume valid hanya untuk fence token identical plus artifact-bound checkpoint. Cross-stage handoff hanya sealed target artifact refs plus chain evidence manifest digest. Tidak ada automatic drop EM6 staging/lineage objects.

## 6. Stage-specific redesign contract

### 6.1 EM7 streaming rebuild contract

EM7 harus dibagi menjadi fase berikut.

#### 6.1.1 Structural EM6 committed-evidence gate

Sebelum scan/rebuild apa pun:

- baca immutable report EM6 dan streaming metadata;
- verifikasi format/algorithm/count/binding/manifest hash;
- buka manifest dan verifikasi sidecars, chunk presence, compressed hashes, logical/artifact chain final, whole-payload hash;
- fail closed bila archive/sidecar/chunk missing/corrupt/unknown;
- tidak wajib full row replay karena itu verifier/backup audit, tetapi structural gate wajib sesuai R3-14.

#### 6.1.2 Streaming validation scan

- Scan `movements`, staging movement rows, `sale_documents`, staging sale rows, `payment_allocations`, staging payment rows, `cash_sessions`, staging cash rows dengan keyset ordering.
- Violations ditulis ke workspace per batch dengan exact counts dan bounded sample payload. Report tidak memuat array violations total.
- Owner corrections dibaca lewat streaming/count/hash/accessor contract dan workspace index per key; tidak ada `ReadonlyMap` total.
- Allocation/payment totals divalidasi set-based di SQLite/workspace indexed tables, bukan `Map` total di JavaScript.
- Cash drawer reconciliation diganti menjadi set-based aggregation per session dengan index; tidak ada query N+1 per closed session tanpa access-path proof.
- Cross/fraud/receivable linkage diperlakukan unbounded `O(N)`.

#### 6.1.3 Shadow rebuild checkpointed

- Rows final exact ditulis deterministic ke shadow objects/tables migration-only dalam batch transactions kecil.
- Batch checkpoint mencatat key range, rows, bytes, batch hash, schema/object version, dan resume ordinal.
- Insert/copy memakai `INSERT ... SELECT` ter-index bila aman, atau batched iterator dengan prepared statement. Ordering logical tidak boleh bergantung physical rowid accident.
- Index/trigger/final object construction mengikuti publication contract `EM7P-SUP-04`; pekerjaan linear tidak terjadi di final activation transaction dan tidak boleh ada object temporary/unregistered.
- Table proof hash dihitung streaming selama write atau verification pass, bukan array hash rows.

#### 6.1.4 Pre-final verification

- Re-read/replay evidence streaming dari target/workspace/archive.
- Validate counts, exact totals, lineage/identity preservation, FK closure, rejected rows zero, sparse/null/presence exact, owner correction provenance.
- Pada copy-forward mode validate selection-aware membership: copied rows exact once, archive-only complement tidak diharapkan physically present, baseline effect tidak double-counted.
- Catat validation token immutable yang berisi input binding, predecessor hash, workspace/manifest hash, table proof hashes, schema inventory hash, dan writer/fence epoch bila relevan.

#### 6.1.5 Final commit minimized

Final transaction hanya boleh:

- memeriksa cheap binding/token equality;
- consume precondition artifact bila contract slice mengharuskannya;
- menulis report/metadata/audit marker;
- melakukan schema/state transition marker yang sudah disiapkan;
- melakukan object publication step yang sudah dibuktikan minimized oleh measurement.

Full validation/rebuild tidak boleh berada di final transaction. Final write-lock, WAL, checkpoint, rollback, commit-to-response gap wajib diukur per scale.

### 6.2 EM8 streaming credit/policy contract

- Exports tetap streaming-row-digest; validator tidak boleh mengembalikan embedded row arrays.
- Credit/policy/approval tables dibaca keyset streaming.
- Owner mapping/transition file harus punya input contract explicit: bila small bounded, cap exact dinyatakan; bila unbounded, ingestion streaming ke workspace. Tidak boleh `JSON.parse(readFileSync())` untuk input yang dapat tumbuh tanpa cap.
- Rebuild credit tables ke shadow objects checkpointed.
- Digit preservation validation membandingkan canonical identifier/digit strings exact; tidak ada numeric coercion.
- Approval transition ordering deterministic dan lineage preserving.
- Final commit minimized sama seperti EM7.
- Failure artifact/owner-review mismatch fail closed, bukan warning.

### 6.3 EM9 readiness/activation contract

- Control DDL tetap control-plane kecil, tetapi artifact predecessor validation harus streaming safe.
- `validateExactStorageReadiness` dipindah ke pre-final readiness scan outside `BEGIN IMMEDIATE` activation.
- Readiness scan harus set-based/index-aware; setiap scan masuk access-path matrix.
- Hasil scan ditulis sebagai readiness token/manifest di workspace atau durable migration-only table.
- Activation transaction hanya verify token/binding/artifact/predecessor/state lalu menulis activation report/state. Scan linear tidak boleh terjadi di dalam write transaction.
- Runtime writer matrix mengikuti artifact/schema exact `EM7P-SUP-04`; inventory generated/verified dari static scan + runtime inventory + migration control-table audit. Unsupported/unknown writer exactness adalah downstream hard gate.
- Drill/continuity artifact validation tetap fail closed. Activation tetap bukan production GO.

### 6.4 EM10 streaming retirement contract

- Tidak ada `snapshot()` rows total. Exact rows disalin streaming/keyset ke shadow/replacement objects checkpointed.
- Table proof hashes dihitung streaming.
- Schema replacement mengikuti publication plan `EM7P-SUP-04`: object construction dan verification linear terjadi pre-seal; final publication minimized dan metadata-only sesuai crash matrix.
- `PRAGMA foreign_keys=OFF` hanya boleh berada dalam scoped migration-only rebuild window yang dinyatakan, bukan lisensi melewati verification. Final gate wajib `PRAGMA foreign_key_check` zero plus invariant domain.
- Stock/projection rebuild mengikuti decision `EM7P-SUP-04`: `movement_stock_exact` adalah satu-satunya exact stock authority; `movement_stock` REAL hanya compatibility projection non-authoritative untuk schema 902–904 dan absent pada final schema 905.
- EM6 staging/lineage/evidence objects mengikuti lifecycle/drop-timing `EM7P-SUP-07A`: tidak boleh didrop sebelum downstream consumer inventory final, archive export binding, cleanup evidence sealed, dan owner retention/privacy decisions; bila copy-forward/federated/audit masih membutuhkan staging atau archive descriptor, retirement harus mempertahankan/export binding yang sah.
- `owner_read_retirement_approval`, `no_supported_consumer_evidence`, `audit_export_archive`, `migration_report_archive`, dan `strict_static_guard_evidence` tetap wajib. Export artifact rows tetap digest commitment, bukan rows embedded.
- Final commit hanya marker/report/publication checks yang sudah diukur.

### 6.5 Orchestrator/evidence cadence contract — authority EM7P-SUP-02

Machine authority untuk versioned CLI orchestrator, cadence schema, measurement binding, scale matrix reduced-order, dan SQLite metrics fallback adalah `docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md` (`em7p-sup02-evidence-cadence.v1`). Section ini hanya ringkasan non-authoritative.

Konsekuensi normatif di dokumen ini:

- chain controller membedakan `prepare` dan `finalize/commit` per stage;
- command surface local CLI versioned adalah `exact-money-em7plus-chain` dengan commands `prepare/finalize/status/verify/measure`; tidak ada network API;
- predecessor/artifact/environment/installation/incarnation binding dibaca dari artifact refs, bukan copy manual;
- serialized result memakai `em7plus-orchestrator-result.v1` dengan closed exit-code taxonomy dan idempotency key exact;
- compatibility cadence lima slice tidak dihapus sepihak; consolidated derived-run hanya schema-defined candidate sampai owner memilih;
- dual-path measurement wajib membandingkan kedua cadence tanpa mengagregasinya menjadi satu fakta;
- measurement proxy tidak pernah menjadi `MEASURED`; unsupported environment menghasilkan evidence partial/blocked exact, bukan pass.

Sampai owner memilih cadence production, implementation tidak boleh mengklaim consolidated cadence sah untuk production.

## 7. Interaction dengan copy-forward dan federated baseline

### 7.1 Migration modes

| mode | input wajib | catatan correctness |
|---|---|---|
| `copyforward_archive_cutoff` | sealed copy-forward target artifact pair, boundary manifest, baseline artifact, row-partition manifest, logical lineage companion, movement ordinal manifest, selection matrix/config digest, closure/preflight measurements | mode default program R2 |
| `full_migration_fallback` | immutable full production snapshot/copy, explicit owner fallback decision atau measurement fallback trigger, full-coverage partition statement | fallback bila closure inflation/window membuat selective copy tidak beneficial |

Tidak ada mode campuran. Bila copy-forward artifact absent pada copy-forward mode, fail closed. Bila fallback dipakai, chain tidak boleh berpura-pura menjadi archive-cutoff; complement archive-only harus explicit kosong/full-coverage.

### 7.2 Boundary-aware invariant algebra — authority EM7P-SUP-03

Machine-checkable invariant equation matrix adalah authority `EM7P-SUP-03` (`boundaryInvariantMatrix`). Section ini hanya ringkasan non-authoritative. Matrix exact mencakup archive complement, copied exact-once, inventory, receivable, cash, journal, sale/payment allocation, movement lineage, reference-copy non-authority, fallback full-coverage equations, failure codes, dan negative oracle IDs.

Invariant lama yang membandingkan full production tables tidak valid pada copy-forward target. Replacement invariant wajib dieksekusi terhadap equation matrix itu, termasuk oracle canonical `+10/-4/-2 => 4`, bukan terhadap prose checklist informal.

### 7.3 Federated bridge constraints

EM7–EM10 tidak boleh merusak input federated bridge:

- logical identity/lineage parent/ref ids/timestamps harus preserved byte/value exact;
- tidak ada auto-remap IDs;
- ordinal allocator/highwater tidak reset;
- partition class/reason upstream pass-through; exact-side rows baru setelah cutover adalah `EXACT_NEW`, bukan reclassification archive facts;
- mutation ledger/lineage migration tetap owner gate XG-22;
- crossing export/report equivalence tetap gate WS-03e/G4, bukan acceptance EM7+ sendiri.

EM7+ boleh menyatakan artifact handoff siap, tetapi tidak boleh menyatakan federated reporting correct tanpa oracle/bridge evidence.

### 7.4 Closure-inflation decision interaction

Copy-forward preflight menghasilkan `GO_14D`, `RENEGOTIATE_WINDOW`, `FALLBACK_CHUNKED_FULL_MIGRATION`, atau `NO_GO` berdasarkan owner thresholds. EM7+ harness harus menyediakan measurement untuk kedua cabang yang masih mungkin:

- archive-cutoff hot dataset dengan closure inflation scenarios;
- full migration fallback 100k–1M plus production-copy shape.

EM7+ tidak memilih threshold closure. Ia hanya menyediakan cost/time/memory/disk/final-lock evidence agar owner dapat menilai cabang.

## 8. Measurement harness contract

### 8.1 Evidence classes yang harus dipisah

Harness wajib memberi label exact pada setiap run:

| class | arti | tidak boleh diklaim sebagai |
|---|---|---|
| `stage_isolated_synthetic` | input schema/state valid dibuat khusus untuk mengukur satu stage | end-to-end migration proof |
| `chain_end_to_end_synthetic` | chain EM6–EM10 dijalankan pada synthetic fixture | production-copy proof |
| `copyforward_shape_fixture` | fixture memakai boundary/baseline/partition shape copy-forward | production-copy proof |
| `production_copy_rehearsal` | copy produksi nyata sesuai WS-00/WS-04 | owner GO; tetap butuh owner decision |
| `negative_oracle` | fixture tamper/corruption/failure injection | success evidence |

Stage-isolated measurement sah untuk menemukan cost/memory EM7–EM10 tanpa menunggu EM6 selesai, tetapi chain acceptance tetap membutuhkan end-to-end evidence.

### 8.2 Scale matrix — authority EM7P-SUP-02

Scale matrix executable reduced-order adalah authority machine `EM7P-SUP-02`. Ringkasannya: acceptance scales 100k/250k/500k/1M sale documents plus production-copy rehearsal; debug smoke 1k bukan acceptance. Matrix prioritas exact, closure depths, repetitions, sampling deterministic seeded boundary-stratified, required cells never-skippable, dan partial environmental evidence semantics berada di artifact itu. Tidak boleh ada cherry-pick cell atau endless combinatorial expansion di luar matrix itu tanpa amendment versioned.

Fixture shape tetap mengikuti adversarial floor `CF-SCALE-PROD-1` sepanjang relevan: ratio rows/sale, closure inflation 1x/±4x/adversarial 8x clusters, lineage depth 0/1/2/5/10/64, mutable churn, audit tail, boundary exact `E0` ±1 microsecond, malformed/postdated rows, unicode/case/deep-path attachment metadata bila masuk scope, zero-row dan 100% rejection adversarial cases.

### 8.3 Metrics wajib

Machine field/cardinality exact untuk measurement artifact adalah authority `EM7P-SUP-02`. Sebagai ringkasan non-authoritative, untuk setiap phase (`preflight`, `input ingest`, `scan`, `validation`, `shadow build`, `archive write`, `archive replay`, `prefinal verification`, `final commit`, `verifier`, `checkpoint`, `evidence export`, `backup`, `restore`, `smoke`) catat minimum:

- wall time dan CPU time;
- rows/sec dan bytes/sec;
- `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, `rss`;
- SQLite native/temp memory posture dan temp B-tree bytes bila tersedia;
- batch count, batch rows min/p50/p99/max, batch bytes;
- workspace bytes, index amplification, workspace WAL peak;
- target database bytes, target WAL peak per wave, checkpoint duration;
- evidence logical/compressed bytes, compression ratio, fsync/rename time;
- final write-lock duration, in-transaction step times, commit-to-response gap;
- rollback time on forced failure;
- disk free before/after/peak requirement;
- query plans, rows examined, temp B-tree/sort indicators;
- error text exact, highest completed scale, missing measurement.

Performance-sensitive primitives dijalankan minimum tiga repetisi pada environment sama bila feasible. Full-chain large-scale minimal satu completion per scale, dengan repetisi tambahan pada 100k/250k untuk variance. Angka ini measurement design minimum, bukan production acceptance threshold.

### 8.4 Kill/resume/failure injection matrix

Kill/resume wajib diuji pada minimum windows berikut untuk setiap stage yang melakukan scan/rebuild:

1. saat input inventory/artifact validation;
2. di tengah scan batch sebelum checkpoint commit;
3. tepat setelah checkpoint commit;
4. di tengah shadow build batch;
5. saat archive chunk write/compression;
6. setelah chunk fsync sebelum manifest update;
7. saat archive replay/verification;
8. sebelum final transaction;
9. di dalam final transaction sebelum commit;
10. setelah final commit sebelum response;
11. saat evidence export/package copy;
12. saat checkpoint/truncate/rename/fsync.

Setiap test menyatakan expected state exact: resume valid, `final_committed`, terminal failure evidence sealed, abort pre-seal, atau quarantine. Tidak boleh hanya assert process tidak crash.

### 8.5 Environmental failure reporting

Bila satu scale tidak dapat dijalankan, failure report machine-readable mengikuti schema/field exact `EM7P-SUP-02`; ringkasan minimum wajib memuat:

- OS/hardware/RAM/free disk per volume/filesystem;
- Node/V8/SQLite/driver/zlib versions;
- command exact, timeout, stderr/error text;
- highest completed scale dan measured metrics;
- missing measurement;
- classification environmental-vs-correctness.

Frasa generic “environment tidak mendukung” tidak valid.

## 9. Disk/WAL/final-lock budget model

Disk model minimum mengikuti copy-forward measurement posture, disesuaikan exact migration:

```text
required_free =
  immutable_input_snapshot_bytes
+ target_peak_bytes
+ target_wal_peak_per_wave
+ shadow_object_peak_bytes
+ workspace_peak_bytes_including_indexes_and_wal
+ sqlite_temp_btree_peak
+ evidence_logical_bytes_peak
+ evidence_compressed_or_uncompressed_peak
+ artifact_package_and_backup_bytes
+ rollback_retention_or_disposable_copy_bytes
+ filesystem_allocation_granularity_slack
+ owner_safety_margin
```

Peak diukur selama run, bukan final size saja. Full fallback harus memasukkan kemungkinan evidence archive EM6 9,5–25,4 GB uncompressed logical rows sebelum gzip ditambah workspace/staging/shadow copy EM7/EM10. Copy-forward mengurangi input rows tetapi closure inflation harus dihitung.

Final-lock model wajib membedakan:

- final stage commit pada derived target;
- final activation/cutover operational;
- checkpoint/truncate file;
- protected backup final;
- writer reopen gate.

Owner numeric thresholds untuk final write-lock/WAL/checkpoint/rollback/window slack tetap open sesuai XG-07. Lane implementation hanya boleh melaporkan measurement complete/incomplete.

## 10. Rollback dan recovery contract

Rollback dibedakan tegas:

1. **Pre-seal derived target:** discard/quarantine target/workspace dan rebuild dari immutable input. Tidak ada reverse SQL terhadap immutable business facts.
2. **Post-seal pre-cutover:** target tidak diaktifkan; quarantine/discard mengikuti data-protection policy. Production lama tetap authoritative.
3. **Post-cutover incident:** restore-only/continuity lane sesuai owner-approved runbook. Tidak ada reverse merge otomatis.
4. **Direct in-place fallback bila owner memintanya:** hanya boleh maju bila final transaction/backup/restore posture diukur; namun dokumen ini tidak merekomendasikannya sebagai path production-scale default.

Recovery tidak boleh bergantung pada live recompute data input setelah input dimutasi/diganti. Trust anchor adalah immutable report+metadata+sealed archive/evidence manifest. Workspace hanya diagnostic post-commit.

Disposable-copy/data-protection inventory harus mencakup input snapshot, target, workspace, evidence plaintext/compressed, backup, restore drill copies, rehearsal copies, dan destruction evidence sesuai WS-00/WS-03d.

## 11. Owner gates yang harus tetap terbuka

Dokumen ini tidak memutuskan gates berikut. Mereka harus dibawa ke Patrick/owner packet:

| gate | status dalam dokumen ini |
|---|---|
| XG-01 implementation dispatch/freeze | tetap tertutup; lane future hanya mulai setelah owner tertulis |
| XG-02/XG-03 WS-01 semantics/interface | precondition coupling tetap berlaku |
| XG-04 EM6 r3 ratification | precondition sebelum downstream implementation final integration |
| XG-05 writer-stop evidence | operational boundary tetap non-cryptographic dan harus owner-approved |
| XG-06 evidence retention/relocation | harus diputuskan sebelum acceptance implementation |
| XG-07 final-lock/WAL/checkpoint/rollback/window numeric thresholds | tetap open; measurement dulu |
| XG-18 freeze/closeout budget dan fallback decision | owner memilih setelah copy-forward measurement |
| XG-19 allocator/highwater ownership | downstream first-write proof tetap gate |
| XG-22 mutation ledger/lineage migration | tetap owner decision |
| XG-26 upstream artifacts availability | precondition integration |
| XG-27 production-copy rehearsal | wajib sebelum GO |
| XG-28 final production GO | not granted |

Owner gates tambahan yang ditemukan lane ini dan harus diratifikasi sebelum implementation dispatch:

1. apakah shadow-target/blue-green derived artifact menjadi architecture resmi EM7+ — technical design contract candidate ada di EM7P-SUP-01, owner ratification tetap terbuka;
2. apakah evidence cadence lima slice dipertahankan atau diganti consolidated versioned contract — schema/cadence candidates dan measurement binding ada di EM7P-SUP-02, owner selection tetap terbuka;
3. artifact/format names dan registry enrollment — matrix enrollment-ready ada di EM7P-SUP-03, registry revision/owner-ratified revalidation tetap terbuka;
4. schema inventory/publication strategy untuk shadow objects dan final exact schema — technical publication contract candidate ada di EM7P-SUP-04, owner/deployment-risk ratification tetap terbuka;
5. apakah direct in-place fallback masih dipertahankan sebagai research/path resmi;
6. downtime/multi-window policy selama derived migration berjalan;
7. retention/drop timing EM6 staging/lineage objects terhadap federated/audit consumers — technical lifecycle/cleanup schema ada di EM7P-SUP-07A, owner retention/privacy decision tetap terbuka.

## 12. Acceptance criteria berlapis

### 12.1 EM6-only success

EM6-only success hanya berarti kriteria WS-02 tercapai: EM6 complete 100k/250k/500k/1M, memory bounded, digest compatibility, archive replay, resume, final-lock measured, verifier streaming. Ia **tidak** berarti EM7–EM10 feasible dan tidak memberi production migration GO.

### 12.2 EM7+ implementation-complete pada fixtures

Lane implementation downstream hanya boleh disebut implementation-complete bila:

- EM7/EM8/EM9/EM10 tidak memakai monolithic `.all()`/array/Map/string patterns pada hot path;
- semua stage memiliki workspace checkpoint/resume dan state machine;
- structural EM6 evidence gate pass/fail exact;
- artifact binding predecessor/copy-forward/fallback lengkap;
- boundary-aware invariant pass pada copy-forward fixtures dan full-coverage invariant pass pada fallback fixtures;
- kill/resume matrix pass;
- measurement 100k/250k/500k/1M lengkap atau exact environmental failure documented;
- final write-lock/WAL/checkpoint/rollback/commit-gap tercatat;
- verifier/backup/package streaming pass;
- `npm run verify` hijau.

Itu pun tetap bukan production GO.

### 12.3 Production-copy rehearsal evidence

Sebelum owner bahkan diminta final GO, WS-04 harus menunjukkan:

- migration mode explicit dan owner-approved;
- copy-forward/baseline/bridge artifacts valid bila mode archive-cutoff;
- EM6 streaming + EM7–EM10 chain atau selection-aware equivalent pass end-to-end pada production copy;
- memory/disk/WAL/final-lock/duration measured;
- rollback/restore drill, final protected backup, startup, smoke POS pass;
- federated crossing reports reconcile atau program tetap NO-GO sesuai G4;
- evidence packet lengkap dan deviations tertulis.

### 12.4 Production migration GO

Production migration GO hanya keputusan owner tertulis setelah G0–G7 program R2 lengkap. Tidak ada kalimat dalam dokumen ini yang boleh dibaca sebagai GO.

## 13. Risiko utama dan mitigasi kontrak

| risiko | kelas | mitigasi kontrak |
|---|---|---|
| EM7/EM10 monolithic memory/WAL fatal | HIGH | streaming/chunked/shadow/resume + scale harness |
| final transaction tetap terlalu panjang | HIGH | prepare/commit split + measurement + owner threshold |
| evidence cadence lima kali membuat window tidak feasible | HIGH | measure compatibility cadence; consolidated cadence hanya owner-approved versioning |
| copy-forward boundary membuat invariant lama false-positive/false-negative | HIGH | selection-aware invariant algebra + negative oracle |
| federated bridge double-count/gap | HIGH | baseline equations + partition manifest + canonical oracle |
| orchestrator manual hash handoff salah | MEDIUM-HIGH | chain controller membaca durable predecessor/manifest |
| direct in-place fallback menyembunyikan partial migration objects | HIGH | tidak direkomendasikan; jika dipertahankan butuh owner-approved proof terpisah |
| retirement drop staging yang masih dibutuhkan downstream | HIGH | consumer inventory/no-supported-consumer evidence + retention decision |
| SQLite object/index publication tidak benar-benar minimized | HIGH | schema inventory proof + measured publication strategy |
| numeric thresholds dipretendkan dari fixture | HIGH | measurement ranges + XG-07 owner ratification |

## 14. Verification lane docs-only

Perintah wajib lane ini: `npm run verify`.

Worktree fresh awalnya tidak mempunyai `node_modules`, sehingga remediasi environment dilakukan dengan `npm ci --ignore-scripts`. Output: 27 packages ditambahkan, 28 packages diaudit, 0 vulnerabilities. Perintah ini tidak mengubah `package.json` atau `package-lock.json`.

Verifikasi lane ini dijalankan berulang dan dilaporkan tanpa cherry-pick. Run pertama setelah consistency sweep **PASS** (`duration_ms 56183.4151`, 1941/1941). Run kedua pada HEAD validator-exactness `bbf9bdf` **FAIL satu performance smoke wall-clock**: `tests/accounting-performance.test.ts` melaporkan `gl p95 324.2817ms exceeds 250ms memory-db smoke bound`, dengan 1940/1941 pass. Test file yang sama kemudian dijalankan isolated 3/3 **PASS**. Run ketiga full `npm run verify` pada HEAD `bbf9bdf` **PASS** (`duration_ms 54195.9602`, 1941/1941). Interpretasi honest: typecheck/static/functional suite hijau pada run pass, tetapi performance smoke tersebut timing-sensitive terhadap full-suite parallel load; satu failure environmental/timing tidak disembunyikan dan bukan bukti regression dari lane docs-only.

```text
npm run typecheck                 PASS pada run full yang pass (tsc --noEmit)
npm run check:exact-money-static  PASS pada run full yang pass (hanya baselined debt existing)
npm test                          PASS 2/3 full runs; FAIL 1/3 hanya accounting-performance wall-clock smoke
tests per run                     1941
full pass counts                  1941/1941, 1940/1941, 1941/1941
isolated accounting-performance   PASS 3/3
pass-run durations                56183.4151 ms; 54195.9602 ms
failing observation               gl p95 324.2817ms > 250ms
```

Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation EM7–EM10 streaming.

## 15. Batas dokumen

Dokumen ini adalah contract evaluation/redesign, bukan independent adversarial review dan bukan implementation plan final. Contract review pendamping menilai konsistensi dokumen ini terhadap authority dan menamai hole yang masih blocking. Implementation hanya boleh direncanakan setelah owner ratification dan independent review yang disyaratkan program.

## 16. Unified strict validator sweep — machine reproduction authority

Section ini adalah authority tunggal untuk strict validation sweep kelima amendment artifacts EM7P-SUP-01/02/03/04/07A. Validator di bawah adalah executable Python bytes. Ia sengaja tidak memakai literal triple-backtick di dalam source; fence markdown hanya pembungkus dokumentasi dan bukan bagian validator.

Scope validator strict:

- membaca artifacts dari committed git blob bytes `HEAD:<path>`, bukan working tree;
- menolak BOM/CR contamination dan multiple/missing `json-machine` fence;
- strict JSON parse dengan duplicate keys fail-closed;
- canonicalization round-trip UTF-8/no-BOM, object keys sorted by UTF-16 code unit, arrays ordered, safe integers only;
- schema closure/common authority fields/design amendment binding;
- recompute `machinePayloadDigestSha256` exact;
- golden vectors positive canonical-byte and digest pass;
- row-specific semantic contract checks;
- deterministic negative mutations dengan expected failure token exact.

Committed artifact inputs yang divalidasi pada initial embedding (digest authority = git blob bytes LF):

| artifact | git blob sha256 | bytes |
|---|---:|---:|
| `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md` | `c3702657d8ffd581449aac3089de90d66fc1aa866d9a50dbdb928affe0f9ed55` | 7954 |
| `docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md` | `91bc5c8cd9e96cce7ac71a396910464ec6e21ce0836ebcff8c0876844a43725d` | 17257 |
| `docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md` | `8272268f0d754ab6e05f0cc24aa8032761d58c8b94d3bafe79e8a3becff0ffa6` | 37571 |
| `docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md` | `5f469ab64c42d9e3ed5cddf17d92706c98063110ea1c3adf333651bbedc74966` | 42746 |
| `docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md` | `5602b48e1740d2dacc3552a957652e4f0af8689161a36a082fe74bc96c221d32` | 15272 |

### 16.1 Validator executable

```python-em7p-sup-validator
import copy
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ARTIFACTS = [
    'docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md',
    'docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md',
    'docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md',
    'docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md',
    'docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md',
]

ROW_META = {
    'EM7P-SUP-01': ('em7p-sup01-shadow-target-architecture.v1', ARTIFACTS[0]),
    'EM7P-SUP-02': ('em7p-sup02-evidence-cadence.v1', ARTIFACTS[1]),
    'EM7P-SUP-03': ('em7p-sup03-artifact-format-registry.v1', ARTIFACTS[2]),
    'EM7P-SUP-04': ('em7p-sup04-schema-publication-strategy.v1', ARTIFACTS[3]),
    'EM7P-SUP-07A': ('em7p-sup07a-em6-staging-lineage-lifecycle.v1', ARTIFACTS[4]),
}

EXPECTED_NEGATIVES = {
    'EM7P-SUP-01': ['NEG-SHADOW-IN-SOURCE', 'NEG-PARTIAL-OPEN', 'NEG-DIRECT-EQUIVALENCE', 'NEG-DIGEST'],
    'EM7P-SUP-02': ['NEG-DIGEST', 'NEG-ENUM', 'NEG-MIXED-CADENCE', 'NEG-PROXY-AS-MEASURED', 'NEG-SCALE-REQUIRED-CLASS-MISSING', 'NEG-OWNER-CADENCE-OVERCLAIM'],
    'EM7P-SUP-03': ['NEG-DIGEST', 'NEG-ENUM', 'NEG-ENROLLED-CLAIM', 'NEG-EMPTY-DIGEST', 'NEG-REFERENCE-ECONOMIC', 'NEG-COMPRESSED-LOGICAL-CONFUSION'],
    'EM7P-SUP-04': ['NEG-DIGEST', 'NEG-ENUM', 'NEG-UNREGISTERED-OBJECT', 'NEG-INDEX-IN-PUBLICATION', 'NEG-REAL-AS-EXACT', 'NEG-WRITER-UNKNOWN'],
    'EM7P-SUP-07A': ['NEG-DIGEST', 'NEG-ENUM', 'NEG-AUTO-DROP', 'NEG-CROSS-RESUME', 'NEG-OWNER-ROW-OVERCLAIM', 'NEG-WORKSPACE-AUTHORITY'],
}

TOP_KEYS = {'schemaVersion', 'rowId', 'authorityClass', 'closureDisposition', 'implementationAuthorization', 'productionGo', 'ownerRowsNotClosed', 'xgRowsNotDecided', 'designAmendment', 'r1HolesClosed', 'ownerDependenciesRecordedNotClosed', 'contract', 'canonicalization', 'goldenVectors', 'negativeExpectations', 'machinePayloadDigestSha256'}
BT = chr(96) * 3


class DuplicateKey(ValueError):
    pass


def no_duplicates(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise DuplicateKey(k)
        out[k] = v
    return out


def json_loads_strict(text):
    return json.loads(text, object_pairs_hook=no_duplicates)


def utf16_key(s):
    return s.encode('utf-16-be', 'surrogatepass')


def check_numbers(value):
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return
    if isinstance(value, int):
        if abs(value) > 9007199254740991:
            raise ValueError('unsafe integer')
        return
    if isinstance(value, float):
        raise ValueError('float forbidden')
    if isinstance(value, list):
        for x in value:
            check_numbers(x)
        return
    if isinstance(value, dict):
        for x in value.values():
            check_numbers(x)


def canon(value):
    check_numbers(value)
    if value is None:
        return 'null'
    if value is True:
        return 'true'
    if value is False:
        return 'false'
    if isinstance(value, int):
        return str(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'))
    if isinstance(value, list):
        return '[' + ','.join(canon(x) for x in value) + ']'
    if isinstance(value, dict):
        keys = sorted(value.keys(), key=utf16_key)
        return '{' + ','.join(canon(k) + ':' + canon(value[k]) for k in keys) + '}'
    raise TypeError(type(value).__name__)


def sha256_text(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def payload_digest(obj):
    stripped = {k: v for k, v in obj.items() if k != 'machinePayloadDigestSha256'}
    return sha256_text('em7plus/amendment-payload/v1\0' + canon(stripped))


def recompute(obj):
    obj['machinePayloadDigestSha256'] = payload_digest(obj)
    return obj


def add(failures, token):
    if token not in failures:
        failures.append(token)


def validate_common(obj, path):
    failures = []
    if set(obj.keys()) != TOP_KEYS:
        add(failures, 'schema-closure-violation')
    row_id = obj.get('rowId')
    if row_id not in ROW_META:
        add(failures, 'artifact-row-identity-mismatch')
        return failures
    schema, expected_path = ROW_META[row_id]
    if path != expected_path or obj.get('schemaVersion') != schema:
        add(failures, 'artifact-row-identity-mismatch')
    if obj.get('authorityClass') != 'DESIGN-AUTHORITATIVE':
        add(failures, 'authority-class-violation')
    if obj.get('closureDisposition') != 'CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION':
        add(failures, 'closure-disposition-violation')
    if obj.get('implementationAuthorization') is not False or obj.get('productionGo') is not False:
        add(failures, 'implementation-production-overclaim')
    if obj.get('ownerRowsNotClosed') != ['EM7P-SUP-05', 'EM7P-SUP-06', 'EM7P-SUP-07B']:
        add(failures, 'owner-row-overclaim')
    if obj.get('xgRowsNotDecided') != 'XG-01..XG-28':
        add(failures, 'xg-overclaim')
    da = obj.get('designAmendment', {})
    if da.get('targetPath') != 'docs/ops/em7plus-scale-redesign-2026-12.md' or da.get('amendmentArtifactPath') != expected_path or da.get('digestAlgorithm') != 'em7plus-amendment-payload-digest-v1' or not isinstance(da.get('baselineRedesignGitBlobSha256'), str) or len(da.get('baselineRedesignGitBlobSha256', '')) != 64:
        add(failures, 'design-amendment-binding-invalid')
    cz = obj.get('canonicalization', {})
    if cz.get('profile') != 'em7plus-canonical-json-r1' or cz.get('charset') != 'UTF-8 no BOM' or cz.get('objectKeys') != 'sorted by UTF-16 code unit' or cz.get('duplicateKeys') != 'fail-closed':
        add(failures, 'canonicalization-profile-mismatch')
    try:
        if payload_digest(obj) != obj.get('machinePayloadDigestSha256'):
            add(failures, 'machine-payload-digest-mismatch')
    except Exception:
        add(failures, 'canonicalization-roundtrip-failure')
    seen_g = []
    for gv in obj.get('goldenVectors', []):
        seen_g.append(gv.get('id'))
        try:
            if canon(gv.get('value')) != gv.get('canonicalBytes'):
                add(failures, 'golden-vector-canonical-mismatch')
            if sha256_text(gv.get('canonicalBytes', '')) != gv.get('sha256'):
                add(failures, 'golden-vector-digest-mismatch')
            reparsed = json_loads_strict(gv.get('canonicalBytes', ''))
            if canon(reparsed) != gv.get('canonicalBytes'):
                add(failures, 'canonicalization-roundtrip-failure')
        except Exception:
            add(failures, 'golden-vector-canonical-mismatch')
    if len(seen_g) != len(set(seen_g)) or not seen_g:
        add(failures, 'golden-vector-cardinality-violation')
    negs = obj.get('negativeExpectations', [])
    ids = [n.get('id') for n in negs]
    if row_id in EXPECTED_NEGATIVES and ids != EXPECTED_NEGATIVES[row_id]:
        add(failures, 'negative-expectation-cardinality-ordering-violation')
    if len(ids) != len(set(ids)):
        add(failures, 'negative-expectation-cardinality-ordering-violation')
    for n in negs:
        if set(n.keys()) != {'expectedFailure', 'id', 'mutation'}:
            add(failures, 'schema-closure-violation')
    return failures


def exact(failures, condition, token):
    if not condition:
        add(failures, token)


def semantic_sup01(c, failures):
    exact(failures, c.get('topology', {}).get('shadowRowsPlacement') == 'inside derived target SQLite file only; never in source file', 'shadow-in-source-forbidden')
    exact(failures, len(c.get('applicationOpenBarrier', [])) == 5 and 'owner operational cutover authorization present' in c.get('applicationOpenBarrier', []), 'partial-target-open-forbidden')
    exact(failures, 'direct-in-place is not equivalent evidence' in c.get('compatibilityCommitments', []), 'direct-in-place-not-equivalent')
    exact(failures, len(c.get('states', [])) == 9 and len(c.get('validTransitionPairs', [])) == 9, 'state-machine-shape-violation')


def semantic_sup02(c, failures):
    exact(failures, sorted(c.keys()) == ['cadenceVariants', 'evidenceCadenceSchema', 'measurementBinding', 'orchestratorContract', 'scaleMeasurementPlan', 'sqliteMetricsFallback'], 'schema-closure-violation')
    exact(failures, c.get('evidenceCadenceSchema', {}).get('productionSelectionState') == 'undecided', 'owner-cadence-selection-overclaim')
    exact(failures, c.get('measurementBinding', {}).get('mixingRule') == 'compare-never-aggregate compatibility-five-slice and consolidated-derived-run facts', 'mixed-cadence-aggregation-forbidden')
    exact(failures, c.get('measurementBinding', {}).get('proxyMayBePromotedToMeasured') is False, 'proxy-not-measured')
    exact(failures, c.get('measurementBinding', {}).get('measurementStatusEnum') == ['MEASURED', 'BLOCKED', 'UNSUPPORTED-METHOD-DECLARED'], 'enum-violation')
    plan = c.get('scaleMeasurementPlan', {})
    exact(failures, plan.get('acceptanceScalesSaleDocuments') == [100000, 250000, 500000, 1000000], 'scale-required-class-missing')
    exact(failures, len(plan.get('reducedOrderMatrix', [])) == 4 and any(r.get('scale') == 1000000 for r in plan.get('reducedOrderMatrix', [])), 'scale-required-class-missing')
    exact(failures, [x.get('name') for x in c.get('orchestratorContract', {}).get('commands', [])] == ['prepare', 'finalize', 'status', 'verify', 'measure'], 'orchestrator-command-shape-violation')


def semantic_sup03(c, failures):
    exact(failures, sorted(c.keys()) == ['archiveDigestEquations', 'artifactRows', 'boundaryInvariantMatrix', 'formatMatrix', 'registryEnrollment', 'trustChainObjectContract'], 'schema-closure-violation')
    rows = c.get('artifactRows', [])
    exact(failures, len(rows) == 16 and len({r.get('artifactSchema') for r in rows}) == 16, 'artifact-row-cardinality-violation')
    exact(failures, all(r.get('normalizationState') == 'deferred-out-of-scope' for r in rows), 'enum-violation')
    exact(failures, c.get('registryEnrollment', {}).get('enrollmentState') == 'ENROLLMENT-READY-AS-DEFERRED-ROWS-NOT-ENROLLED', 'unverified-registry-enrollment-claim')
    eq = c.get('archiveDigestEquations', {})
    exact(failures, 'never absent/null' in eq.get('emptyArchiveDigest', ''), 'empty-digest-not-absent')
    exact(failures, eq.get('compressedVsLogicalRule') == 'compressed digest never substitutes for logical digest; neither substitutes for typed SQLite rowDigest', 'compressed-logical-digest-confusion')
    inv = {x.get('id'): x for x in c.get('boundaryInvariantMatrix', [])}
    exact(failures, len(inv) == 9, 'invariant-cardinality-violation')
    exact(failures, 'economicEffect=0' in inv.get('INV-REFERENCE-COPY', {}).get('equation', ''), 'reference-copy-economic-effect')


def semantic_sup04(c, failures):
    exact(failures, sorted(c.keys()) == ['crashWindowMatrix', 'exactStockDecision', 'migrationControlledObjectInventory', 'publicationPlan', 'runtimeWriterInventory', 'schemaInventoryArtifact', 'schemaPatches', 'schemaVersionMap', 'shadowObjectContract'], 'schema-closure-violation')
    si = c.get('schemaInventoryArtifact', {})
    exact(failures, si.get('objectKindEnum') == ['table', 'index', 'trigger', 'view'], 'enum-violation')
    exact(failures, si.get('completenessRule') == 'runtime inventory must enumerate every sqlite_schema object in derived target; design inventory below is migration-controlled subset and never a substitute for runtime complete inventory', 'unregistered-schema-object')
    objs = c.get('migrationControlledObjectInventory', [])
    exact(failures, len(objs) == 77 and len({(o.get('stage'), o.get('objectKind'), o.get('objectName')) for o in objs}) == 77, 'schema-inventory-cardinality-violation')
    exact(failures, c.get('publicationPlan', {}).get('publicationTransactionBudgetRule') == 'only metadata-only DDL plus marker/report writes; linear row copy, validation scan, and index build are forbidden', 'linear-index-build-in-publication')
    exact(failures, c.get('exactStockDecision', {}).get('exactConsumerRule') == 'exact consumers must read movement_stock_exact or exact movement facts; reading movement_stock as exact authority is contract violation', 'compatibility-real-not-exact-authority')
    exact(failures, c.get('runtimeWriterInventory', {}).get('classificationRule') == 'every writer to migration-controlled object must be classified with evidence ref; unknown or unclassified writer fail-closed before EM9 activation', 'unknown-writer-fail-closed')


def semantic_sup07a(c, failures):
    exact(failures, sorted(c.keys()) == ['cleanupEvidenceSchema', 'consumerMatrix', 'dropTiming', 'lineageEvidenceObjects', 'stageAttemptStateMachine', 'stagingLifecycle', 'stagingObjects', 'workspaceIdentityContract'], 'schema-closure-violation')
    exact(failures, c.get('cleanupEvidenceSchema', {}).get('lifecycleStateEnum') == ['REQUIRED-INPUT', 'REBUILD-CONSUMED', 'VERIFICATION-PRESERVED', 'CONSUMER-PRESERVED', 'EXPORT-BOUND', 'ELIGIBLE-FOR-DROP', 'DROPPED', 'QUARANTINED'], 'enum-violation')
    exact(failures, c.get('stagingLifecycle', {}).get('noAutomaticDrop') is True, 'automatic-staging-drop-forbidden')
    exact(failures, c.get('workspaceIdentityContract', {}).get('resumeRule') == 'resume is valid only for same fence token plus artifact-bound checkpoint; any input/contract/environment/schema mismatch requires new attemptEpoch', 'resume-binding-mismatch')
    exact(failures, c.get('dropTiming', {}).get('technicalEligibilityIsNotPermission') is True, 'owner-retention-overclaim')
    exact(failures, c.get('workspaceIdentityContract', {}).get('crossStageHandoffRule') == 'only sealed target artifact refs plus chain evidence manifest digest cross stages; workspace content never implicitly authorizes next stage', 'workspace-not-cross-stage-authority')
    exact(failures, len(c.get('stagingObjects', [])) == 4, 'staging-object-cardinality-violation')


def semantic_validate(obj):
    failures = []
    c = obj.get('contract', {})
    row = obj.get('rowId')
    if row == 'EM7P-SUP-01':
        semantic_sup01(c, failures)
    elif row == 'EM7P-SUP-02':
        semantic_sup02(c, failures)
    elif row == 'EM7P-SUP-03':
        semantic_sup03(c, failures)
    elif row == 'EM7P-SUP-04':
        semantic_sup04(c, failures)
    elif row == 'EM7P-SUP-07A':
        semantic_sup07a(c, failures)
    return failures


def validate_object(obj, path):
    return validate_common(obj, path) + semantic_validate(obj)


def mutate(obj, neg_id):
    m = copy.deepcopy(obj)
    row = m['rowId']
    if neg_id == 'NEG-DIGEST':
        m['r1HolesClosed'] = list(m['r1HolesClosed']) + ['NEGATIVE-MUTATION']
        return m
    if neg_id == 'NEG-ENUM':
        if row == 'EM7P-SUP-02':
            m['contract']['measurementBinding']['measurementStatusEnum'] = ['BAD']
        elif row == 'EM7P-SUP-03':
            m['contract']['artifactRows'][0]['normalizationState'] = 'contract-exact-candidate'
        elif row == 'EM7P-SUP-04':
            m['contract']['schemaInventoryArtifact']['objectKindEnum'] = ['bad']
        elif row == 'EM7P-SUP-07A':
            m['contract']['cleanupEvidenceSchema']['lifecycleStateEnum'] = ['BAD']
    elif row == 'EM7P-SUP-01' and neg_id == 'NEG-SHADOW-IN-SOURCE':
        m['contract']['topology']['shadowRowsPlacement'] = 'inside source SQLite file'
    elif row == 'EM7P-SUP-01' and neg_id == 'NEG-PARTIAL-OPEN':
        m['contract']['applicationOpenBarrier'] = []
    elif row == 'EM7P-SUP-01' and neg_id == 'NEG-DIRECT-EQUIVALENCE':
        m['contract']['compatibilityCommitments'].remove('direct-in-place is not equivalent evidence')
    elif row == 'EM7P-SUP-02' and neg_id == 'NEG-MIXED-CADENCE':
        m['contract']['measurementBinding']['mixingRule'] = 'aggregation allowed'
    elif row == 'EM7P-SUP-02' and neg_id == 'NEG-PROXY-AS-MEASURED':
        m['contract']['measurementBinding']['proxyMayBePromotedToMeasured'] = True
    elif row == 'EM7P-SUP-02' and neg_id == 'NEG-SCALE-REQUIRED-CLASS-MISSING':
        m['contract']['scaleMeasurementPlan']['reducedOrderMatrix'] = [r for r in m['contract']['scaleMeasurementPlan']['reducedOrderMatrix'] if r['scale'] != 1000000]
    elif row == 'EM7P-SUP-02' and neg_id == 'NEG-OWNER-CADENCE-OVERCLAIM':
        m['contract']['evidenceCadenceSchema']['productionSelectionState'] = 'owner-selected'
    elif row == 'EM7P-SUP-03' and neg_id == 'NEG-ENROLLED-CLAIM':
        m['contract']['registryEnrollment']['enrollmentState'] = 'ENROLLED'
    elif row == 'EM7P-SUP-03' and neg_id == 'NEG-EMPTY-DIGEST':
        m['contract']['archiveDigestEquations']['emptyArchiveDigest'] = 'absent or null allowed'
    elif row == 'EM7P-SUP-03' and neg_id == 'NEG-REFERENCE-ECONOMIC':
        for x in m['contract']['boundaryInvariantMatrix']:
            if x['id'] == 'INV-REFERENCE-COPY':
                x['equation'] = 'reference rows may carry economic effect'
    elif row == 'EM7P-SUP-03' and neg_id == 'NEG-COMPRESSED-LOGICAL-CONFUSION':
        m['contract']['archiveDigestEquations']['compressedVsLogicalRule'] = 'compressed digest may substitute logical digest'
    elif row == 'EM7P-SUP-04' and neg_id == 'NEG-UNREGISTERED-OBJECT':
        m['contract']['schemaInventoryArtifact']['completenessRule'] = 'unregistered objects allowed'
    elif row == 'EM7P-SUP-04' and neg_id == 'NEG-INDEX-IN-PUBLICATION':
        m['contract']['publicationPlan']['publicationTransactionBudgetRule'] = 'linear index build allowed in publication'
    elif row == 'EM7P-SUP-04' and neg_id == 'NEG-REAL-AS-EXACT':
        m['contract']['exactStockDecision']['exactConsumerRule'] = 'movement_stock REAL may be exact authority'
    elif row == 'EM7P-SUP-04' and neg_id == 'NEG-WRITER-UNKNOWN':
        m['contract']['runtimeWriterInventory']['classificationRule'] = 'unknown writer allowed'
    elif row == 'EM7P-SUP-07A' and neg_id == 'NEG-AUTO-DROP':
        m['contract']['stagingLifecycle']['noAutomaticDrop'] = False
    elif row == 'EM7P-SUP-07A' and neg_id == 'NEG-CROSS-RESUME':
        m['contract']['workspaceIdentityContract']['resumeRule'] = 'changed input may resume same attemptEpoch'
    elif row == 'EM7P-SUP-07A' and neg_id == 'NEG-OWNER-ROW-OVERCLAIM':
        m['contract']['dropTiming']['technicalEligibilityIsNotPermission'] = False
    elif row == 'EM7P-SUP-07A' and neg_id == 'NEG-WORKSPACE-AUTHORITY':
        m['contract']['workspaceIdentityContract']['crossStageHandoffRule'] = 'workspace content may authorize next stage'
    else:
        raise ValueError('no mutator for ' + neg_id)
    return recompute(m)


def extract_machine(blob):
    text = blob.decode('utf-8')
    fence = BT + 'json-machine\n'
    end = '\n' + BT
    parts = text.split(fence)
    if len(parts) != 2:
        raise ValueError('json-machine fence cardinality violation')
    tail = parts[1]
    if end not in tail:
        raise ValueError('json-machine fence terminator missing')
    body = tail.split(end, 1)[0]
    return json_loads_strict(body)


def main():
    results = []
    total_negative = 0
    passed_negative = 0
    for path in ARTIFACTS:
        blob = subprocess.check_output(['git', 'cat-file', 'blob', 'HEAD:' + path])
        blob_sha = hashlib.sha256(blob).hexdigest()
        artifact = {'path': path, 'gitBlobSha256': blob_sha, 'byteSize': len(blob), 'positiveFailures': [], 'positivePass': False, 'negativeResults': []}
        try:
            if blob.startswith(b'\xef\xbb\xbf') or b'\r' in blob:
                artifact['positiveFailures'].append('artifact-byte-shape-violation')
            obj = extract_machine(blob)
            artifact['rowId'] = obj.get('rowId')
            artifact['schemaVersion'] = obj.get('schemaVersion')
            artifact['machinePayloadDigestSha256'] = obj.get('machinePayloadDigestSha256')
            pf = validate_object(obj, path)
            artifact['positiveFailures'] = pf
            artifact['positivePass'] = not pf
            for neg in obj.get('negativeExpectations', []):
                total_negative += 1
                mutated = mutate(obj, neg['id'])
                failures = validate_object(mutated, path)
                ok = failures == [neg['expectedFailure']]
                passed_negative += 1 if ok else 0
                artifact['negativeResults'].append({'id': neg['id'], 'expectedFailure': neg['expectedFailure'], 'observedFailures': failures, 'pass': ok})
        except Exception as exc:
            artifact['positiveFailures'].append('artifact-parse-or-extraction-failure')
            artifact['exception'] = type(exc).__name__ + ': ' + str(exc)
        artifact['pass'] = artifact['positivePass'] and all(x['pass'] for x in artifact['negativeResults'])
        results.append(artifact)
    validator_bytes = Path(sys.argv[0]).read_bytes()
    out = {
        'schemaVersion': 'em7plus-validation-transcript.v1',
        'validatorSha256': hashlib.sha256(validator_bytes).hexdigest(),
        'artifactCount': len(results),
        'artifactsPassed': sum(1 for x in results if x['pass']),
        'negativeExpectationsPassed': passed_negative,
        'negativeExpectationsTotal': total_negative,
        'pass': all(x['pass'] for x in results),
        'artifacts': results,
    }
    print(canon(out))
    return 0 if out['pass'] else 1


if __name__ == '__main__':
    sys.exit(main())

```

### 16.2 Strict reproduction procedure

Reproduction harus dilakukan dari committed bytes, bukan copy manual:

1. `git cat-file blob HEAD:docs/ops/em7plus-scale-redesign-2026-12.md` menjadi byte stream LF exact.
2. Extract strict tepat satu byte range antara opening fence `python-em7p-sup-validator` dan closing fence berikutnya. Hasil extraction harus byte-equal validator di section 16.1 dan tidak boleh fallback ke working tree.
3. Jalankan extracted validator dari repository root. Validator sendiri membaca kelima artifacts memakai `git cat-file blob HEAD:<artifact-path>`.
4. Output stdout harus tepat satu canonical JSON line `em7plus-validation-transcript.v1`; exit code wajib `0`.
5. Buang tepat satu terminal transport line-ending dari stdout (`CRLF` pada Windows atau `LF` pada POSIX); payload canonical JSON yang tersisa tidak mempunyai trailing newline. Payload itu dibandingkan byte-exact terhadap isi fence transcript pada section 16.3. Bila ada lebih dari satu line-ending, line-ending di tengah payload, atau extractor memakai normalisasi/fuzzy matching lain, reproduction invalid.

### 16.3 Validation transcript committed

Status final sweep: transcript di bawah adalah output actual extracted validator dari committed bytes. Payload canonical JSON tidak mempunyai trailing LF; newline terminal stdout proses adalah transport process, bukan bagian payload.

```json-em7p-sup-validation-transcript
{"artifactCount":5,"artifacts":[{"byteSize":7954,"gitBlobSha256":"c3702657d8ffd581449aac3089de90d66fc1aa866d9a50dbdb928affe0f9ed55","machinePayloadDigestSha256":"343296f2968e8bb99012e1a349b760906403a51915648f26d872102d7986ce3f","negativeResults":[{"expectedFailure":"shadow-in-source-forbidden","id":"NEG-SHADOW-IN-SOURCE","observedFailures":["shadow-in-source-forbidden"],"pass":true},{"expectedFailure":"partial-target-open-forbidden","id":"NEG-PARTIAL-OPEN","observedFailures":["partial-target-open-forbidden"],"pass":true},{"expectedFailure":"direct-in-place-not-equivalent","id":"NEG-DIRECT-EQUIVALENCE","observedFailures":["direct-in-place-not-equivalent"],"pass":true},{"expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true}],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md","positiveFailures":[],"positivePass":true,"rowId":"EM7P-SUP-01","schemaVersion":"em7p-sup01-shadow-target-architecture.v1"},{"byteSize":17257,"gitBlobSha256":"91bc5c8cd9e96cce7ac71a396910464ec6e21ce0836ebcff8c0876844a43725d","machinePayloadDigestSha256":"bf3c807bd5a5858f8c9f15aec7cb2c557ef0f3ff80c55696f2a0fc7304a3784f","negativeResults":[{"expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"expectedFailure":"enum-violation","id":"NEG-ENUM","observedFailures":["enum-violation"],"pass":true},{"expectedFailure":"mixed-cadence-aggregation-forbidden","id":"NEG-MIXED-CADENCE","observedFailures":["mixed-cadence-aggregation-forbidden"],"pass":true},{"expectedFailure":"proxy-not-measured","id":"NEG-PROXY-AS-MEASURED","observedFailures":["proxy-not-measured"],"pass":true},{"expectedFailure":"scale-required-class-missing","id":"NEG-SCALE-REQUIRED-CLASS-MISSING","observedFailures":["scale-required-class-missing"],"pass":true},{"expectedFailure":"owner-cadence-selection-overclaim","id":"NEG-OWNER-CADENCE-OVERCLAIM","observedFailures":["owner-cadence-selection-overclaim"],"pass":true}],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md","positiveFailures":[],"positivePass":true,"rowId":"EM7P-SUP-02","schemaVersion":"em7p-sup02-evidence-cadence.v1"},{"byteSize":37571,"gitBlobSha256":"8272268f0d754ab6e05f0cc24aa8032761d58c8b94d3bafe79e8a3becff0ffa6","machinePayloadDigestSha256":"6cf862b11e22db6ebbfe9445b8a27cbfe9d14b3d1e3afb9881c1089df834a081","negativeResults":[{"expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"expectedFailure":"enum-violation","id":"NEG-ENUM","observedFailures":["enum-violation"],"pass":true},{"expectedFailure":"unverified-registry-enrollment-claim","id":"NEG-ENROLLED-CLAIM","observedFailures":["unverified-registry-enrollment-claim"],"pass":true},{"expectedFailure":"empty-digest-not-absent","id":"NEG-EMPTY-DIGEST","observedFailures":["empty-digest-not-absent"],"pass":true},{"expectedFailure":"reference-copy-economic-effect","id":"NEG-REFERENCE-ECONOMIC","observedFailures":["reference-copy-economic-effect"],"pass":true},{"expectedFailure":"compressed-logical-digest-confusion","id":"NEG-COMPRESSED-LOGICAL-CONFUSION","observedFailures":["compressed-logical-digest-confusion"],"pass":true}],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md","positiveFailures":[],"positivePass":true,"rowId":"EM7P-SUP-03","schemaVersion":"em7p-sup03-artifact-format-registry.v1"},{"byteSize":42746,"gitBlobSha256":"5f469ab64c42d9e3ed5cddf17d92706c98063110ea1c3adf333651bbedc74966","machinePayloadDigestSha256":"43b43d87fcd1f65b6f0ffebf8cea49278e92ec922cb93a6dcf8e0f9d10266367","negativeResults":[{"expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"expectedFailure":"enum-violation","id":"NEG-ENUM","observedFailures":["enum-violation"],"pass":true},{"expectedFailure":"unregistered-schema-object","id":"NEG-UNREGISTERED-OBJECT","observedFailures":["unregistered-schema-object"],"pass":true},{"expectedFailure":"linear-index-build-in-publication","id":"NEG-INDEX-IN-PUBLICATION","observedFailures":["linear-index-build-in-publication"],"pass":true},{"expectedFailure":"compatibility-real-not-exact-authority","id":"NEG-REAL-AS-EXACT","observedFailures":["compatibility-real-not-exact-authority"],"pass":true},{"expectedFailure":"unknown-writer-fail-closed","id":"NEG-WRITER-UNKNOWN","observedFailures":["unknown-writer-fail-closed"],"pass":true}],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md","positiveFailures":[],"positivePass":true,"rowId":"EM7P-SUP-04","schemaVersion":"em7p-sup04-schema-publication-strategy.v1"},{"byteSize":15272,"gitBlobSha256":"5602b48e1740d2dacc3552a957652e4f0af8689161a36a082fe74bc96c221d32","machinePayloadDigestSha256":"72a693558b7ac13fd6e9daf9f4ff64297ca45ca12937919ab67b20a457436bc3","negativeResults":[{"expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"expectedFailure":"enum-violation","id":"NEG-ENUM","observedFailures":["enum-violation"],"pass":true},{"expectedFailure":"automatic-staging-drop-forbidden","id":"NEG-AUTO-DROP","observedFailures":["automatic-staging-drop-forbidden"],"pass":true},{"expectedFailure":"resume-binding-mismatch","id":"NEG-CROSS-RESUME","observedFailures":["resume-binding-mismatch"],"pass":true},{"expectedFailure":"owner-retention-overclaim","id":"NEG-OWNER-ROW-OVERCLAIM","observedFailures":["owner-retention-overclaim"],"pass":true},{"expectedFailure":"workspace-not-cross-stage-authority","id":"NEG-WORKSPACE-AUTHORITY","observedFailures":["workspace-not-cross-stage-authority"],"pass":true}],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md","positiveFailures":[],"positivePass":true,"rowId":"EM7P-SUP-07A","schemaVersion":"em7p-sup07a-em6-staging-lineage-lifecycle.v1"}],"artifactsPassed":5,"negativeExpectationsPassed":28,"negativeExpectationsTotal":28,"pass":true,"schemaVersion":"em7plus-validation-transcript.v1","validatorSha256":"eb5bc14832a53982eb07b35fd490d7546968da34cd8c86493ca74a5861ae9457"}
```

### 16.4 Honest closure posture

Pass validator membuktikan machine closure internal kelima design artifacts pada committed bytes. Ia tidak membuktikan implementation correctness, tidak menjalankan migration, tidak mengukur production copy, tidak meratifikasi owner rows, tidak enrollment registry aktual, dan tidak memberi production GO. Rows tetap `CLOSED-CONTRACT-CANDIDATE` pada level design-authoritative, bukan implementation authorization.
