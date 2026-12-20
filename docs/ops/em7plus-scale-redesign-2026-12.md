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
| evidence-em9 | schema 904 dormant | drill bundle + evidence package finalization | database + drill evidence | linear scan/copy; quiet floor fixed |
| EM9 final commit | 904→904 active | readiness validation, stage-local activation report/state | scan readiness atas core exact tables | scan linear; mutation kecil |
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

- stage-local activation report hash EM9 durable;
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

`validateExactStorageReadiness` (line ±74) melakukan readiness scans/aggregates atas exact columns. `BEGIN IMMEDIATE` write transaction dimulai di line ±166 sebelum precondition validation selesai. Ini berarti scan linear dapat berjalan sambil write-lock dipegang. Memory failure lebih kecil daripada EM7/EM10 karena aggregate rows tidak selalu dimaterialkan, tetapi final-lock risk tetap nyata.

Control-plane EM9 tidak butuh chunked row copy, tetapi kontrak harus memindahkan semantic readiness scan ke pre-final validation dan menyisakan token/binding equality plus state/report writes di `migration-final-commit-transaction`.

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

Production-scale design-authoritative path adalah **shadow-target/blue-green derived artifact** sesuai machine contract `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md` (`em7p-sup01-shadow-target-architecture.v3`). Section ini hanya ringkasan non-authoritative; file amendment itu adalah authority tunggal untuk state machine, placement shadow rows, open barrier, compatibility commitments, dan failure rules.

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

Machine authority untuk artifact/format names, versioned registry matrix, canonical artifact rows, producer/consumer, cardinality/ordering, digest binding, archive equations, invariant equation matrix, dan enrollment mechanics adalah `docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md` (`em7p-sup03-artifact-format-registry.v3`). Section ini hanya ringkasan non-authoritative; tidak ada proposal terpisah di dokumen ini yang boleh dibaca sebagai authority kedua.

Artifact family minimum meliputi input inventory, execution contract, workspace descriptor, stage archive rows/chunks/manifest, chain evidence manifest, evidence cadence, orchestrator result, scale measurement, schema inventory, publication plan, runtime writer inventory, migration-state cleanup evidence, validation transcript, dan canonicalization suite. Matrix enrollment-ready tersebut sengaja tetap `deferred-out-of-scope` sampai registry revision/owner-ratified revalidation aktual; artifact ini tidak mengklaim enrollment sudah terjadi.

Registry integration path machine-enumerable untuk amendment family ini: (1) SUP markdown artifacts adalah dependency documents git-tracked, bukan registry artifact rows canonical JSON; (2) document identity adalah external SHA-256 atas git blob content bytes; embedded payload digest hanya validation self-digest; (3) canonicalization dialect `em7plus-canonical-json-r1` belum registered dan memerlukan explicit registry dialect amendment sebelum artifact-row enrollment apapun; (4) registry lane harus mengklasifikasi semantic movement redesign, memperbarui dependency pin redesign ke final blob digest evaluated commit, mencatat lima path `docs/ops/em7p-sup/` sebagai added dependency paths+digests, menjalankan revalidation executor/transcript, dan tetap menjaga family `em7plus-proposal-formats` `deferred-out-of-scope` sampai owner/ratified upgrade. Tidak ada silent normalization upgrade.

Artifact ini additive terhadap artifact owner/current. Ia tidak menggantikan semantic snapshot, serial lock, drill bundle, export digest, atau migration reports kecuali owner meratifikasi versioning baru.

### 5.4 Common state machine — withdrawn legacy vocabulary

`WITHDRAWN-NON-NORMATIVE-BY-EM7P-SUP-R2-TEMPLATEFIX`: vocabulary lowercase legacy yang sebelumnya berada di section ini (`initialized`, `input_inventory_sealed`, `scanning`, `scan_complete`, `shadow_building`, `shadow_build_complete`, `archive_sealed`, `prefinal_validated`, `final_ready`, `final_committed`, `evidence_exported`, `sealed`, `quarantined`, dan varian failure-nya) **withdrawn sebagai authority**. Ia hanya histori editorial dan tidak boleh dibaca active/normative, tidak boleh dipakai implementation contract, dan tidak mempunyai mapping satu-satu yang diklaim karena vocabulary itu mencampur stage-attempt lifecycle, topology lifecycle, publication state, dan evidence lifecycle.

Authority allocation tunggal sekarang:

| topik | authority machine |
|---|---|
| topology shadow-target/blue-green, failure/quarantine/discard safety envelope, activation guard | `EM7P-SUP-01` schema `em7p-sup01-shadow-target-architecture.v3` |
| workspace identity, fencing, resume, stage-attempt lifecycle | `EM7P-SUP-07A` schema `em7p-sup07a-em6-staging-lineage-lifecycle.v3` |
| EM6 staging/lineage lifecycle, cleanup evidence, drop eligibility technical | `EM7P-SUP-07A` schema yang sama |
| artifact lifecycle/enrollment/archive digest/trust-chain object shape | `EM7P-SUP-03` schema `em7p-sup03-artifact-format-registry.v3` |
| schema object publication/crash matrix | `EM7P-SUP-04` schema `em7p-sup04-schema-publication-strategy.v3` |

Dua istilah yang sebelumnya ambiguous dipisah exact:

1. `migration-final-commit-transaction` adalah write transaction migration-internal yang meminimized final marker/report/publication checks; ia bukan blue/green activation dan bukan owner operational cutover.
2. `owner-operational-cutover` adalah activation blue/green owner-gated setelah sealed candidate/evidence barrier; ia berada di luar migration write transaction dan diatur `EM7P-SUP-01`.

`em9-control-activation-transaction` adalah DDL/control transition EM9 yang hanya mengaktifkan control schema di dalam migration-controlled target; ia disjoint dari `migration-final-commit-transaction` dan tidak pernah menjadi `owner-operational-cutover`.
3. `stage-local activation/report` adalah marker/report migration-internal pada stage seperti EM9; ia bukan blue/green activation, bukan `owner-operational-cutover`, dan tidak memberi production GO. Unqualified `activation`/`cutover` di luar terminology ini invalid.

Sweep rule: setiap occurrence `activation-transaction` atau `migration-final-commit transaction` dalam dokumen ini harus dibaca sebagai `migration-final-commit-transaction` hanya bila konteksnya stage-local write transaction; ia tidak pernah berarti `owner-operational-cutover`. Bila suatu statement tidak cocok dengan pemisahan ini, statement itu invalid dan harus diamendemen, bukan ditafsirkan bebas.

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

Machine authority untuk schema inventory artifact, publication plan, schema version mapping 901–905, shadow object naming/placement, index build timing, publication ordering, crash matrix, exact stock authority, dan runtime writer inventory adalah `docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md` (`em7p-sup04-schema-publication-strategy.v3`). Section ini hanya ringkasan non-authoritative.

Konsekuensi normatif: replaced source tables tidak menjadi active objects besar pada derived target; rows ditransformasi ke registered shadow tables selama prepare. Index linear dibangun pada shadow tables sebelum seal dengan final logical index names. Publication transaction hanya metadata-only rename/trigger/view/marker/report/journal steps. Runtime complete sqlite_schema inventory tetap evidence measured wajib; design inventory migration-controlled tidak pernah menggantikannya.

### 5.7 Workspace/fencing/resume dan EM6 staging lifecycle — authority EM7P-SUP-07A

Machine authority untuk workspace identity, input/execution binding hash, fence token, resume rules, cross-stage handoff, EM6 staging/lineage lifecycle, consumer matrix, cleanup evidence schema, dan drop-timing constraints adalah `docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md` (`em7p-sup07a-em6-staging-lineage-lifecycle.v3`). Section ini hanya ringkasan non-authoritative.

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
- Index/trigger/final object construction mengikuti publication contract `EM7P-SUP-04`; pekerjaan linear tidak terjadi di `migration-final-commit-transaction` dan tidak boleh ada object temporary/unregistered.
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

### 6.3 EM9 readiness/final-commit contract

- Control DDL tetap control-plane kecil, tetapi artifact predecessor validation harus streaming safe.
- `validateExactStorageReadiness` dipindah ke pre-final readiness scan outside the `BEGIN IMMEDIATE` write transaction.
- Readiness scan harus set-based/index-aware; setiap scan masuk access-path matrix.
- Hasil scan ditulis sebagai readiness token/manifest di workspace atau durable migration-only table.
- EM9 `migration-final-commit-transaction` hanya verify token/binding/artifact/predecessor/state lalu menulis stage-local activation report/state. Scan linear tidak boleh terjadi di dalam write transaction. Transaction ini bukan owner-operational-cutover blue/green.
- Runtime writer matrix mengikuti artifact/schema exact `EM7P-SUP-04`; inventory generated/verified dari static scan + runtime inventory + migration control-table audit. Unsupported/unknown writer exactness adalah downstream hard gate.
- Drill/continuity artifact validation tetap fail closed. EM9 final commit/report tetap bukan production GO dan bukan `owner-operational-cutover`.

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

Machine authority untuk versioned CLI orchestrator, cadence schema, measurement binding, scale matrix reduced-order, dan SQLite metrics fallback adalah `docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md` (`em7p-sup02-evidence-cadence-contract.v3`). Section ini hanya ringkasan non-authoritative.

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

Setiap test menyatakan expected state exact: resume valid, `FINAL-COMMITTED`, `FAILED-CLOSED` dengan evidence sealed, abort pre-seal, atau `QUARANTINED` sesuai authority `EM7P-SUP-07A`. Tidak boleh hanya assert process tidak crash.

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
- `owner-operational-cutover` sesuai EM7P-SUP-01;
- checkpoint/truncate file;
- protected backup final;
- writer reopen gate.

Owner numeric thresholds untuk final write-lock/WAL/checkpoint/rollback/window slack tetap open sesuai XG-07. Lane implementation hanya boleh melaporkan measurement complete/incomplete.

## 10. Rollback dan recovery contract

Rollback dibedakan tegas:

1. **Pre-seal derived target:** discard/quarantine target/workspace dan rebuild dari immutable input. Tidak ada reverse SQL terhadap immutable business facts.
2. **Post-seal pre-cutover:** target tidak diaktifkan; quarantine/discard mengikuti data-protection policy. Production lama tetap authoritative.
3. **Post-cutover incident:** restore-only/continuity lane sesuai owner-approved runbook. Tidak ada reverse merge otomatis.
4. **Direct in-place fallback bila owner memintanya:** hanya boleh maju bila final transaction/backup/restore posture diukur; namun direct in-place tidak equivalent sebagai evidence class terhadap shadow-target/blue-green dan tidak boleh memakai evidence/architecture posture artifact EM7P-SUP-01 tanpa amendment terpisah.

Recovery tidak boleh bergantung pada live recompute data input setelah input dimutasi/diganti. Trust anchor adalah immutable report+metadata+sealed archive/evidence manifest. Workspace hanya diagnostic post-commit.

Disposable-copy/data-protection inventory harus mencakup input snapshot, target, workspace, evidence plaintext/compressed, backup, restore drill copies, rehearsal copies, dan destruction evidence sesuai WS-00/WS-03d.

## 11. Owner gates yang harus tetap terbuka

Design rows yang sudah menjadi machine-authoritative contract candidate di lane ini **bukan open architecture question** dan tidak boleh dikembalikan sebagai owner-choice design. Owner gates yang tetap terbuka hanya dispatch, measurement, deployment/cutover risk, ratification registry, dan production GO.

| gate | status exact |
|---|---|
| XG-01 implementation dispatch/freeze | tetap tertutup; tidak ada implementation authorization |
| XG-02/XG-03 WS-01 semantics/interface | precondition coupling tetap berlaku |
| XG-04 EM6 r3 ratification | precondition integration |
| XG-05 writer-stop evidence | operational boundary tetap owner-approved |
| XG-06 evidence retention/relocation/trust custody | owner/registry dependency tetap terbuka |
| XG-07 final-lock/WAL/checkpoint/rollback/window numeric thresholds | MEASUREMENT-BOUND |
| XG-18 freeze/closeout budget dan fallback decision | measurement+copy-forward owner decision |
| XG-19 allocator/highwater ownership | downstream first-write proof gate |
| XG-22 mutation ledger/lineage migration | owner decision |
| XG-26 upstream artifacts availability | precondition integration |
| XG-27 production-copy rehearsal | wajib sebelum GO |
| XG-28 final production GO | not granted |

Closure boundaries per design row:

1. shadow-target/blue-green architecture adalah design-authoritative candidate di EM7P-SUP-01; owner gate hanya implementation dispatch, deployment risk, downtime/window, operational cutover, dan GO.
2. evidence cadence schema/cadence candidate ada di EM7P-SUP-02; production cadence selection tetap owner decision setelah measurement.
3. artifact/format matrix dan registry amendment model ada di EM7P-SUP-03; registry revision, enrollment aktual, dan owner/ratified revalidation tetap terbuka.
4. schema inventory/publication candidate ada di EM7P-SUP-04; runtime complete measured inventory dan deployment-risk acceptance tetap terbuka.
5. workspace/fencing/staging lifecycle candidate ada di EM7P-SUP-07A; privacy/retention/drop permission tetap owner decision.
6. direct-in-place bukan production-equivalent path; ia research non-equivalent saja kecuali owner-approved proof terpisah yang tidak meminjam evidence posture shadow-target.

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
| direct in-place fallback menyembunyikan partial migration objects | HIGH | non-equivalent evidence class; jika dipertahankan sebagai research butuh owner-approved proof terpisah dan tidak boleh mewarisi evidence posture shadow-target |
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

Round-6 correction: the validator is **not embedded in this document**. The executable authority is the separate committed file `docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py`; the reproduction executor is `docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py`. Both are pure Python/stdlib files. This section is evidence and procedure only, not validator source authority.

### 16.1 Executable artifacts and exact input authority

- validator path: `docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py`
- executor path: `docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py`
- canonicalization authority: `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md`
- adversarial fixture authority: `docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json`
- subject artifacts: five `docs/ops/em7p-sup/em7p-sup-*.md` contract documents enumerated in the validator.

For committed validation, input bytes are exact git blob content bytes at the evaluated commit. Git object headers, working-tree bytes, newline conversion, and filesystem metadata are excluded. Artifact embedded JSON payloads remain exactly the bytes between one opening `json-contract` fence and the next closing fence; those input bytes may contain insignificant JSON whitespace and are canonicalized only as specified in the independent canonical specification.

Machine schema authority is externally locked in the committed validator. For each row, the validator computes `SHA256(UTF8("em7plus/machine-schema-lock/v1") || 0x00 || canonicalJsonBytes(machineSchema))` and requires equality with the committed per-row lock constant before using that schema. A paired contract mutation plus embedded schema weakening therefore fails closed as `machine-schema-lock-violation`; artifact schema version v4 itself is unchanged in round-5 because no artifact schema bytes were intentionally amended.

Round-6 semantic authority adds three exact constraints. First, parsing normalizes object dictionaries into canonical key order before semantic evaluation, so object member order is representation-only. Fixture mutations are applied to the object model, serialized as input bytes, and reparsed through the same total canonical parser before validation; the pure order fixture intentionally does not reseal its digest, so PASS requires unchanged canonical payload digest. Parser rejection reasons propagate unchanged into artifact failure tokens, so depth and other canonical rejections remain machine-exact end-to-end. Second, machine-authoritative values are externally pinned: exact per-row contract digests use `SHA256(UTF8("em7plus/contract-lock/v1") || 0x00 || canonicalJsonBytes(contract))`, and exact whole-payload digests use the existing payload digest preimage excluding only root `machinePayloadDigestSha256`. Granular schema/state/enum oracles run first so legacy adversarial fixtures retain attributable failure tokens; contract/payload lock checks run after them to fail closed any otherwise-valid value mutation. Envelope schema validation runs before direct envelope field reads. The exact amendment machinery is ordered: amend the artifact payload; recompute its embedded payload digest; recompute machine-schema, contract, and payload lock constants under their exact domain separators; commit artifact and validator lock changes together; regenerate the transcript; pass working and negative modes before commit; then prove byte-exact reproduction from committed bytes. Third, canonical input is explicitly bounded to maximum nesting depth 256 with exact reason `nesting-depth-out-of-domain`; the boundary is machine-vectorized in the independent canonical specification, and deep generated artifact mutations are adversarial fixtures exact for both in-boundary depth 256 and out-of-domain depth excess rather than prose-only coverage.

### 16.2 Strict reproduction procedure

Working precommit smoke:

```text
python docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py working
```

Committed-byte authority:

```text
python docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py committed HEAD
```

Negative reproduction self-test:

```text
python docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py negative
```

Committed mode materializes exact `git show <commit>:<path>` bytes for validator, canonical spec, fixture catalog, redesign, and all five subject artifacts into a temporary mirror, then executes the validator bytes from that mirror. The validator writes exactly one JSON line plus exactly one terminal LF to stdout. The embedded transcript below is exactly the bytes between the transcript fences, including exactly one terminal LF and no additional blank line. Reproduction passes only if stdout is byte-equal to those extracted transcript bytes; there is no stripping, normalization, tolerance mode, or terminal-LF exception. Any extra or missing byte is transcript mismatch.

Negative reproduction rule: raw extraction with an extra/missing terminal LF, a validator byte mismatch, a nonzero stderr byte, or a nonzero validator exit must fail reproduction. The executor reports byte counts and SHA-256 digests for validator, stdout, stderr, and transcript.

### 16.3 Validation transcript committed

Transcript schema is `em7plus-validation-transcript.v6`; closure remains `MACHINE-VALIDATED-INTERNAL-ONLY` only when all positive artifacts, all internal negatives, all external adversarial fixtures, all canonical vectors, and the redesign sweep pass. This evidence does not claim registry ratification, independent technical verdict, implementation authorization, runtime evidence, owner decision, or production GO.

```json-em7p-sup-validation-transcript
{"artifactRefs":[{"artifactDigestSha256":"6edc7ab58e78d3cb137c4e8dc2ef98df0b2399a83521875a0a4fb151b6683f1d","artifactRef":"docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md","schemaVersion":"em7p-sup01-shadow-target-architecture.v4"},{"artifactDigestSha256":"3763db6de54a30fbe9eab51269a858462447f098a004e632820f7733b8150490","artifactRef":"docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md","schemaVersion":"em7p-sup02-evidence-cadence-contract.v4"},{"artifactDigestSha256":"96e14b4844533d9fb21282738eee925ce7dc87a87eea5985b0cff0e8fd044a98","artifactRef":"docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md","schemaVersion":"em7p-sup03-artifact-format-registry.v4"},{"artifactDigestSha256":"150281d3d559eb8fc0075ef91b1395852384ae62174f86634eb14ffdacc10fa1","artifactRef":"docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md","schemaVersion":"em7p-sup04-schema-publication-strategy.v4"},{"artifactDigestSha256":"326ef397ed33a0f1a921358d2c76c1ddbd6cc8ea9f5128605d4bf47fe054c5da","artifactRef":"docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md","schemaVersion":"em7p-sup07a-em6-staging-lineage-lifecycle.v4"}],"artifactResults":[{"artifactId":"EM7P-SUP-01","blobSha256":"6edc7ab58e78d3cb137c4e8dc2ef98df0b2399a83521875a0a4fb151b6683f1d","failures":[],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md"},{"artifactId":"EM7P-SUP-02","blobSha256":"3763db6de54a30fbe9eab51269a858462447f098a004e632820f7733b8150490","failures":[],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md"},{"artifactId":"EM7P-SUP-03","blobSha256":"96e14b4844533d9fb21282738eee925ce7dc87a87eea5985b0cff0e8fd044a98","failures":[],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md"},{"artifactId":"EM7P-SUP-04","blobSha256":"150281d3d559eb8fc0075ef91b1395852384ae62174f86634eb14ffdacc10fa1","failures":[],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md"},{"artifactId":"EM7P-SUP-07A","blobSha256":"326ef397ed33a0f1a921358d2c76c1ddbd6cc8ea9f5128605d4bf47fe054c5da","failures":[],"pass":true,"path":"docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md"}],"canonicalizationVectorResults":{"entries":[{"expected":"accept","id":"CV-P1-empty-object","pass":true},{"expected":"accept","id":"CV-P2-simple-object","pass":true},{"expected":"accept","id":"CV-P3-string-object","pass":true},{"expected":"accept","id":"CV-P4-exact-escaping","pass":true},{"expected":"accept","id":"CV-P5-root-only-exclusion","pass":true},{"expected":"accept","id":"CV-P6-insignificant-whitespace-input","pass":true},{"expected":"accept","id":"CV-P7-distinct-keys-same-integer","pass":true},{"expected":"accept","id":"CV-P8-distinct-keys-max-safe-integer","pass":true},{"expected":"accept","id":"CV-P9-max-nesting-depth-256","pass":true},{"expected":"accept","id":"CV-P10-object-member-order-insignificant","pass":true},{"expected":"reject","id":"CV-N1-duplicate-key","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N2-float","observedReason":"number-out-of-domain","pass":true},{"expected":"reject","id":"CV-N3-negative-zero","observedReason":"number-out-of-domain","pass":true},{"expected":"reject","id":"CV-N4-lone-surrogate","observedReason":"malformed-unicode","pass":true},{"expected":"reject","id":"CV-N5-nonascii-key","observedReason":"key-out-of-domain","pass":true},{"expected":"reject","id":"CV-N6-exponent","observedReason":"number-out-of-domain","pass":true},{"expected":"reject","id":"CV-N7-trailing-byte","observedReason":"trailing-bytes","pass":true},{"expected":"reject","id":"CV-N8-empty-input","observedReason":"json-lexical-invalid","pass":true},{"expected":"reject","id":"CV-N9-array-root-digest","observedReason":"digest-root-not-object","pass":true},{"expected":"reject","id":"CV-N10-overlap-duplicate-float-second","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N11-overlap-duplicate-exponent-second","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N12-overlap-duplicate-negative-zero-second","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N13-overlap-duplicate-float-first","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N14-overlap-duplicate-valid-integer-control","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N15-overlap-duplicate-large-integer-second","observedReason":"duplicate-key","pass":true},{"expected":"reject","id":"CV-N16-nesting-depth-257-exceeded","observedReason":"nesting-depth-out-of-domain","pass":true},{"expected":"reject","id":"CV-N17-reviewer-498-array-nesting","observedReason":"nesting-depth-out-of-domain","pass":true},{"expected":"accept","id":"BV-P1-empty","pass":true},{"expected":"accept","id":"BV-P2-abc","pass":true},{"expected":"accept","id":"BV-P3-binary-nul","pass":true},{"expected":"reject","id":"BV-N1-digest-mismatch","pass":true}],"passed":31,"specFailures":[],"total":31},"decisionBinding":{"bindings":[],"registrySnapshotDigestSha256":null,"registrySnapshotRef":null,"schemaVersion":"xg-decision-binding-v1"},"externalFixtureResults":{"entries":[{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-enum-violation:$.stateMachine.transitions[*].to","id":"R2-P01-SUP01-BAD-ENDPOINT","observedFailures":["schema-enum-violation:$.stateMachine.transitions[*].to"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-uniqueness-violation:$.stateMachine.states","id":"R2-P02-SUP01-DUPLICATE-STATE","observedFailures":["schema-uniqueness-violation:$.stateMachine.states"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-cardinality-violation:$.applicationOpenBarrier","id":"R2-P03-SUP01-DUPLICATE-BARRIER-ENTRY","observedFailures":["schema-cardinality-violation:$.applicationOpenBarrier"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-keyset-violation:$.measurementBinding","id":"R2-P04-SUP02-UNKNOWN-NESTED","observedFailures":["schema-keyset-violation:$.measurementBinding"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-type-violation:$.measurementBinding.requiredRootFields","id":"R2-P05-SUP02-ROOTFIELDS-TYPE","observedFailures":["schema-type-violation:$.measurementBinding.requiredRootFields"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-type-violation:$.orchestratorContract.commands[*].requiredArgs","id":"R2-P06-SUP02-ARGS-TYPE","observedFailures":["schema-type-violation:$.orchestratorContract.commands[*].requiredArgs"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"schema-type-violation:$.boundaryInvariantMatrix[*].equation","id":"R2-P07-SUP03-EMPTY-EQUATION","observedFailures":["schema-type-violation:$.boundaryInvariantMatrix[*].equation"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"schema-keyset-violation:$.artifactRows[*]","id":"R2-P08-SUP03-UNKNOWN-ROW-FIELD","observedFailures":["schema-keyset-violation:$.artifactRows[*]"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"schema-type-violation:$.migrationControlledObjectInventory[*].shadowName","id":"R2-P09-SUP04-SHADOWNAME-TYPE","observedFailures":["schema-type-violation:$.migrationControlledObjectInventory[*].shadowName"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"schema-enum-violation:$.schemaVersionMap[*].stage","id":"R2-P10-SUP04-UNKNOWN-STAGE","observedFailures":["schema-enum-violation:$.schemaVersionMap[*].stage"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"schema-uniqueness-violation:$.stageAttemptStateMachine.validTransitionPairs","id":"R2-P11-SUP07A-BAD-ENDPOINT","observedFailures":["schema-uniqueness-violation:$.stageAttemptStateMachine.validTransitionPairs"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-enum-violation:$.stateMachine.transitions[*].from","id":"X01-SUP01-TERMINAL-OUTGOING","observedFailures":["schema-enum-violation:$.stateMachine.transitions[*].from"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-enum-violation:$.stateMachine.transitions[*].guard","id":"X02-SUP01-ACTIVATION-GUARD","observedFailures":["schema-enum-violation:$.stateMachine.transitions[*].guard"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"schema-enum-violation:$.stageAttemptStateMachine.terminalStates[*]","id":"X03-SUP07A-TERMINAL-CONTRADICTION","observedFailures":["schema-enum-violation:$.stageAttemptStateMachine.terminalStates[*]"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"fence-binding-incomplete","id":"X04-SUP07A-FENCE-ENV-MISSING","observedFailures":["fence-binding-incomplete"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-enum-violation:$.orchestratorContract.resultEnum[*]","id":"X05-SUP02-BAD-RESULT-ENUM","observedFailures":["schema-enum-violation:$.orchestratorContract.resultEnum[*]"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"schema-enum-violation:$.artifactRows[*].custodyFamily","id":"X06-SUP03-CUSTODY-BAD","observedFailures":["schema-enum-violation:$.artifactRows[*].custodyFamily"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-closure-violation","id":"X07-ROOT-UNKNOWN","observedFailures":["schema-closure-violation"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"machine-payload-digest-mismatch","id":"X08-DIGEST-STALE","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"closure-vocabulary-overclaim","id":"X09-CLOSURE-OVERCLAIM","observedFailures":["closure-vocabulary-overclaim"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"state-graph-failure-coverage-missing","id":"R3-AP14-SUP01-FAILURE-PATH-WEAKENED","observedFailures":["state-graph-failure-coverage-missing"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-enum-violation:$.orchestratorContract.resultEnum[*]","id":"R3-AP16-SUP02-RESULT-ENUM-SYSTEMATIC-RENAME","observedFailures":["schema-enum-violation:$.orchestratorContract.resultEnum[*]"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"schema-enum-violation:$.stateMachine.transitions[*].guard","id":"R3-AP17-SUP01-DISCARD-GUARD-WEAKENED","observedFailures":["schema-enum-violation:$.stateMachine.transitions[*].guard"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-type-violation:$.measurementBinding.mixingRule","id":"R3-VAC-TYPE-STRING-TO-ARRAY","observedFailures":["schema-type-violation:$.measurementBinding.mixingRule"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-nullability-violation:$.measurementBinding.mixingRule","id":"R3-VAC-NULLABILITY-STRING-TO-NULL","observedFailures":["schema-nullability-violation:$.measurementBinding.mixingRule"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-cardinality-violation:$.measurementBinding.requiredRootFields","id":"R3-VAC-CARDINALITY-REMOVE-REQUIRED-ROOTFIELD","observedFailures":["schema-cardinality-violation:$.measurementBinding.requiredRootFields"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"state-graph-endpoint-invalid","id":"R3-AP18-SUP07A-SINGLE-BAD-ENDPOINT","observedFailures":["state-graph-endpoint-invalid"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"machine-schema-lock-violation","id":"R4-SELFSCHEMA-SUP04-PAIRED-SCHEMAPATCHES-WEAKENING","observedFailures":["machine-schema-lock-violation"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedOutcome":"pass","id":"R5-ORDER-SUP02-EXITCODEMAP-REVERSAL-REPRESENTATION-ONLY","observedFailures":[],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"orchestrator-result-enum-violation","id":"R5-ORDER-SUP02-EXITCODEMAP-VALUE-SWAP-MASKED-BY-ORDER","observedFailures":["orchestrator-result-enum-violation"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"contract-lock-violation","id":"R5-VALUE-SUP01-VALID-GUARD-SWAP-NO-SCHEMA-CHANGE","observedFailures":["contract-lock-violation"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"contract-lock-violation","id":"R5-VALUE-SUP04-SCHEMAPATCH-STAGE-EM8-TO-EM6-NO-SCHEMA-CHANGE","observedFailures":["contract-lock-violation"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"nesting-depth-out-of-domain","id":"R5-DEPTH-SUP02-RESULTENUM-WRAP-257","observedFailures":["nesting-depth-out-of-domain"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-type-violation:$.designAmendment","id":"R6-ROBUST-SUP02-DESIGNAMENDMENT-TYPE-SHIFT","observedFailures":["schema-type-violation:$.designAmendment"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-type-violation:$.orchestratorContract.resultEnum[*]","id":"R5-DEPTH-SUP02-RESULTENUM-WRAP-252-IN-BOUND","observedFailures":["schema-type-violation:$.orchestratorContract.resultEnum[*]"],"pass":true}],"fixtureLoadFailures":[],"passed":35,"total":35},"independentTechnicalVerdict":"absent-not-claimed","internalNegativeResults":{"entries":[{"artifactId":"EM7P-SUP-01","expectedFailure":"shadow-in-source-forbidden","id":"NEG-SHADOW-IN-SOURCE","observedFailures":["shadow-in-source-forbidden"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"partial-target-open-forbidden","id":"NEG-PARTIAL-OPEN","observedFailures":["partial-target-open-forbidden"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"direct-in-place-not-equivalent","id":"NEG-DIRECT-EQUIVALENCE","observedFailures":["direct-in-place-not-equivalent"],"pass":true},{"artifactId":"EM7P-SUP-01","expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-enum-violation:$.measurementBinding.measurementStatusEnum[*]","id":"NEG-ENUM","observedFailures":["schema-enum-violation:$.measurementBinding.measurementStatusEnum[*]"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"mixed-cadence-aggregation-forbidden","id":"NEG-MIXED-CADENCE","observedFailures":["mixed-cadence-aggregation-forbidden"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"proxy-not-measured","id":"NEG-PROXY-AS-MEASURED","observedFailures":["proxy-not-measured"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"scale-required-class-missing","id":"NEG-SCALE-REQUIRED-CLASS-MISSING","observedFailures":["scale-required-class-missing"],"pass":true},{"artifactId":"EM7P-SUP-02","expectedFailure":"schema-enum-violation:$.evidenceCadenceSchema.productionSelectionState","id":"NEG-OWNER-CADENCE-OVERCLAIM","observedFailures":["schema-enum-violation:$.evidenceCadenceSchema.productionSelectionState"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"schema-enum-violation:$.artifactRows[*].normalizationState","id":"NEG-ENUM","observedFailures":["schema-enum-violation:$.artifactRows[*].normalizationState"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"unverified-registry-enrollment-claim","id":"NEG-ENROLLED-CLAIM","observedFailures":["unverified-registry-enrollment-claim"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"empty-digest-not-absent","id":"NEG-EMPTY-DIGEST","observedFailures":["empty-digest-not-absent"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"reference-copy-economic-effect","id":"NEG-REFERENCE-ECONOMIC","observedFailures":["reference-copy-economic-effect"],"pass":true},{"artifactId":"EM7P-SUP-03","expectedFailure":"compressed-logical-digest-confusion","id":"NEG-COMPRESSED-LOGICAL-CONFUSION","observedFailures":["compressed-logical-digest-confusion"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"schema-enum-violation:$.schemaInventoryArtifact.objectKindEnum[*]","id":"NEG-ENUM","observedFailures":["schema-enum-violation:$.schemaInventoryArtifact.objectKindEnum[*]"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"unregistered-schema-object","id":"NEG-UNREGISTERED-OBJECT","observedFailures":["unregistered-schema-object"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"linear-index-build-in-publication","id":"NEG-INDEX-IN-PUBLICATION","observedFailures":["linear-index-build-in-publication"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"compatibility-real-not-exact-authority","id":"NEG-REAL-AS-EXACT","observedFailures":["compatibility-real-not-exact-authority"],"pass":true},{"artifactId":"EM7P-SUP-04","expectedFailure":"unknown-writer-fail-closed","id":"NEG-WRITER-UNKNOWN","observedFailures":["unknown-writer-fail-closed"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"machine-payload-digest-mismatch","id":"NEG-DIGEST","observedFailures":["machine-payload-digest-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"schema-enum-violation:$.cleanupEvidenceSchema.lifecycleStateEnum[*]","id":"NEG-ENUM","observedFailures":["schema-enum-violation:$.cleanupEvidenceSchema.lifecycleStateEnum[*]"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"automatic-staging-drop-forbidden","id":"NEG-AUTO-DROP","observedFailures":["automatic-staging-drop-forbidden"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"resume-binding-mismatch","id":"NEG-CROSS-RESUME","observedFailures":["resume-binding-mismatch"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"owner-retention-overclaim","id":"NEG-OWNER-ROW-OVERCLAIM","observedFailures":["owner-retention-overclaim"],"pass":true},{"artifactId":"EM7P-SUP-07A","expectedFailure":"workspace-not-cross-stage-authority","id":"NEG-WORKSPACE-AUTHORITY","observedFailures":["workspace-not-cross-stage-authority"],"pass":true}],"passed":28,"total":28},"redesignSweep":{"activationTransactionCount":0,"activeLegacyLowercaseStateCount":0,"closedContractTokenCount":0,"directInPlaceEquivalenceCount":0,"ownerChoiceArchitectureCount":0,"passes":true,"r1HolesClosedCount":0,"requiredDisjointTermsPresent":true},"schema":"em7plus-validation-transcript.v6","subjectDigestSha256":"f645e054c8193ba6922131f2c5fe712ac5b2e7fdca08ca528f004825e9a917ff","summary":{"artifactsPassed":5,"artifactsTotal":5,"canonicalVectorsPassed":31,"canonicalVectorsTotal":31,"externalFixturesPassed":35,"externalFixturesTotal":35,"implementationAuthorization":false,"internalNegativesPassed":28,"internalNegativesTotal":28,"machineClosureStatus":"MACHINE-VALIDATED-INTERNAL-ONLY","ownerRowsUnresolved":["EM7P-SUP-05","EM7P-SUP-06","EM7P-SUP-07B"],"productionGo":false},"validatorSha256":"e79a01b6f359d93ca5a26a6b9cc7c5354d159e5991ba866a38b6f843544a90cb","validatorVersion":"em7p-sup-strict-validator.v6"}
```

### 16.4 Honest closure posture

Machine validation proves only: ordered lexical input disposition, exact input parsing/canonicalization/digest arithmetic, externally locked recursive closed schema enforcement with attributable failure tokens, state-machine/guard/enum positive-contract exactness, hole-specific acceptance reference resolution, adversarial fixture failure closure, and transcript reproduction. It does **not** prove implementation correctness, production measurement, registry enrollment ratification, owner approval, runtime behavior, or operational safety. Artifact closure vocabulary remains `PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE`.

### 16.5 Authority consolidation sweep — machine-enumerable rule

The validator scans only sections before this section for withdrawn lowercase state vocabulary, ambiguous activation-transaction wording, direct-in-place equivalence, `CLOSED-CONTRACT` overclaim, `r1HolesClosed`, and owner-choice architecture framing. Section 16 is excluded because it is permitted to name forbidden tokens as inspection evidence. Required disjoint terms remain `migration-final-commit-transaction`, `em9-control-activation-transaction`, and `owner-operational-cutover`.
