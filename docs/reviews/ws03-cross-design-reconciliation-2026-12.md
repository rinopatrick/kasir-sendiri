# Rekonsiliasi lintas-desain WS-02/WS-03b/c/d/e — 2026-12

Tanggal: 2026-12
Lane: `plan-ws03-cross-design-reconciliation`
Status: **docs-only cross-design contract; implementation freeze tetap tertutup; bukan owner approval; bukan production GO**
Scope perubahan lane: hanya dokumen desain/lane prompt yang diizinkan dan dokumen ini. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority dan cara membaca

Dokumen ini adalah reconciliation contract tunggal untuk vocabulary, artifact boundary, sequencing, dan gate routing lintas:

- WS-01 cost/evidence contract sebagai precondition WS-02;
- WS-02/EM6 streaming R3;
- WS-03b/c archive boundary/baseline amended v1.1;
- WS-03d copy-forward engine R3;
- WS-03e federated reporting bridge R3.

Aturan precedence:

1. Owner decision tertulis dan program R2 tetap di atas semua dokumen desain.
2. Untuk istilah/artifact/sequencing yang tercakup di sini, dokumen ini adalah cross-design authority. Perubahan berikutnya wajib amendment versioned, bukan silent alias.
3. Detail internal masing-masing workstream tetap mengikuti desain authoritative workstream itu selama tidak bertentangan dengan dokumen ini.
4. Lane prompt adalah dispatch instruction, bukan semantic authority kedua. Bila lane prompt dan design reconciliation bertentangan, lane STOP dan minta amendment.
5. Tidak ada bagian dokumen ini yang membuka implementation freeze, memutuskan owner gate, atau memberi production GO.

Amendemen yang sudah dimasukkan pada lane ini:

- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` §0A — temporal canon, baseline artifact canonical, oracle output, bridge evidence non-circular;
- `docs/ops/copy-forward-engine-design-2026-12.md` §0A dan §21.5/§11.1 — legacy alias, artifact companion, `_cf_session` binding;
- `docs/ops/federated-reporting-bridge-design-2026-12.md` §0A — alias `T0econUtc`/`E0`, dependency artifact exact, ordinal producer split;
- `docs/ops/ws01-scale-cost-fix-design-2026-12.md` §12.1 — streaming/count/hash/accessor coupling WS-02;
- lane prompts 18–21 — required reading, artifact names, temporal spelling, companion outputs.

## 1. Temporal lexicon tunggal

### 1.1 Canon normatif

| Simbol/istilah | Type exact | Meaning authoritative | Relasi/translation normatif |
|---|---|---|---|
| `E0` | instant UTC integer microseconds | Economic/business-effect cutoff. Row dengan canonical business/effect time `== E0` inclusive berada di sisi exact/copy-forward; tidak masuk opening baseline effect. | Canonical symbol tunggal. |
| `T0econUtc` | instant UTC integer microseconds | Spelling wire/provenance federated-v2 untuk nilai yang sama. | `T0econUtc == E0` byte/value-equal. Bukan cutoff kedua. |
| `E0Utc` | field/property spelling UTC dalam schema WS-03b/c | Representasi serialized UTC dari nilai `E0`. | `E0Utc == E0` byte/value-equal. Bukan cutoff kedua dan bukan lisensi memakai bare `T0`. |
| `T0`, `T0Utc` | legacy spelling | Alias historis pada dokumen R2/v1.1 lama. | Harus diterjemahkan ke `E0`; dilarang pada artifact/field/code/prose baru kecuali sedang mendokumentasikan compatibility literal. |
| `B0` | business-date ordinal/date pada `businessTimezone` | Tanggal bisnis yang memuat `E0`, diproduksi timezone compiler. | Date-only fields dibandingkan terhadap `B0` memakai entity rule; instant fields terhadap `E0`. Production timezone `Asia/Jakarta`. |
| `P0_T` | typed boundary per table `T` | Physical baseline-input membership boundary pada input yang benar-benar menurunkan signed baseline artifact. | `P0` adalah koleksi/vector `{P0_T}`; bukan timestamp dan bukan scalar global. |
| `H_T` | typed boundary per table `T` | Final freeze ingestion/membership/ownership boundary pada frozen snapshot `S_final`. | `H` adalah koleksi/vector `{H_T}`; bukan scalar global. |
| `H.utc` | optional instant UTC | Timestamp observasi freeze. | Hanya diagnostic/audit. Tidak pernah dibandingkan dengan business/effect time. |
| ingestion time / membership position | physical ordering/presence | Apakah row physically present/tercakup pada snapshot/boundary. | Dipakai untuk `P0_T`/`H_T`, completeness, highwater, membership digest. |
| business/effect time | economic time | Kapan effect ekonomi row berlaku menurut canonical entity rule. | Dipakai untuk `E0`, baseline-vs-activity, late-backdated/postdated classification. |
| timezone compiler | versioned compiler | Production `LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE` dalam `Asia/Jakarta` menjadi `E0` UTC + `B0`; host timezone-independent. | Explicit non-midnight hanya fixture/rehearsal atau owner temporal amendment tertulis. |

`H0` pada opname adalah domain-specific movement highwater/ordinal untuk session itu. Ia bukan freeze boundary `H`, bukan `H_T` generik, dan tidak boleh disingkat menjadi `H` tanpa qualifier. Fraud checkpoint highwater dan `initialMovementHighwaterId` juga domain-specific.

Comparison matrix:

| Comparison | Legal? | Reason |
|---|---|---|
| business/effect time vs `E0` | ya | sama domain economic time |
| date-only business date vs `B0` | ya, melalui compiler/entity rule | sama domain business date |
| key/membership position vs `P0_T`/`H_T` table sama | ya | sama physical table boundary type |
| business timestamp vs `H.utc` | **tidak** | economic time vs observation timestamp |
| timestamp vs `H_T`/`P0_T` | **tidak** | type mismatch |
| scalar integer global vs `H`/`P0` | **tidak** | keduanya typed vectors per table |

### 1.2 Timezone/date precision

Production compiler harus menghasilkan local midnight dalam `businessTimezone`; default program adalah `Asia/Jakarta`. Bila boundary day tidak dapat dibuktikan exact untuk report family tertentu, crossing report family itu fail-closed. Date-only legacy fields tidak boleh diperlakukan sebagai UTC midnight implicit tanpa entity temporal rule dari registry.

## 2. Partition vocabulary tunggal

### 2.1 Upstream migration enum

Authoritative upstream enum adalah `CF-PARTITION-ENUM-V1`:

| Partition | Meaning | Economic treatment |
|---|---|---|
| `EXACT_ACTIVITY_COPY` | row/fact economic effect `>= E0` yang physically copied untuk exact activity | activity exact candidate |
| `BASELINE_EFFECT` | row pre-`E0` atau late-backdated yang mempengaruhi opening/economic equation | represented dalam baseline atau applied once sebagai post-baseline adjustment sesuai membership oracle |
| `REFERENCE_COPY` | row physically copied hanya untuk lineage/FK/evidence tanpa economic effect baru | evidence only; never activity |
| `ARCHIVE_ONLY_DETAIL` | row tidak physically copied; detail authoritative tetap archive/projection | archive leg only |
| `REJECT_QUARANTINED` | row tidak dapat dipartisi aman | fail/quarantine; production GO memerlukan unresolved critical quarantine nol |

Precedence: `REJECT_QUARANTINED > EXACT_ACTIVITY_COPY > BASELINE_EFFECT > REFERENCE_COPY > ARCHIVE_ONLY_DETAIL`.

Completeness invariant per selective table: jumlah kelima partition pada source rows at `H` harus reconcile exact. Copied rows wajib row-level manifest. `ARCHIVE_ONLY_DETAIL` boleh complement count/digest/highwater/rationale bila besar, tetapi complement harus cukup untuk verifier/federated set-difference.

### 2.2 Exact-side dan visibility/read-model labels

`EXACT_NEW` bukan upstream migration output. Ia hanya exact-side origin class untuk row/fact pertama kali ditulis runtime exact setelah cutover melalui mutation ledger/lineage.

`COPY_FORWARD_ACTIVITY`, `ARCHIVE_ONLY`, dan `QUARANTINED` juga bukan upstream migration output. Mereka hanya compatibility/read-model visibility labels melalui `CF-BRIDGE-VISIBILITY-MAP-V1`:

| Physical/upstream fact | Read-model compatibility label | Federated-v2 authoritative class |
|---|---|---|
| physically copied `EXACT_ACTIVITY_COPY` | `COPY_FORWARD_ACTIVITY` | `EXACT_ACTIVITY_COPY` |
| first post-cutover exact runtime row | tidak berlaku upstream | `EXACT_NEW` |
| `BASELINE_EFFECT` | `BASELINE_EFFECT`/not activity | `BASELINE_EFFECT` |
| `REFERENCE_COPY` | `REFERENCE_COPY`/not activity | `REFERENCE_COPY` |
| `ARCHIVE_ONLY_DETAIL` | `ARCHIVE_ONLY` visibility | `ARCHIVE_ONLY_DETAIL` |
| `REJECT_QUARANTINED` | `QUARANTINED` visibility | `REJECT_QUARANTINED` |

Compatibility label boleh diterjemahkan untuk consumer lama, tetapi tidak boleh disimpan sebagai authoritative partition, tidak boleh masuk upstream manifest, dan tidak boleh mengubah exactly-once semantics. Consumer yang memakai enum lain tanpa translation versioned fail-closed.

Reason literals lama `ALREADY_REPRESENTED_IN_T0_BASELINE` dan `LATE_BACKDATED_NOT_IN_T0_BASELINE` tetap compatibility literals. Interpretasi authoritative mereka memakai `E0/P0`; literal tidak diganti in-place karena dapat menjadi wire/data compatibility constraint. Nama canonical baru berbasis `P0` hanya boleh additive dengan mapping exact.

## 3. Artifact producer/consumer matrix

“Signed/CAS” berarti payload canonical/content-addressed SHA-256 dan, bila termasuk trust boundary owner/operator, dibungkus envelope signature/witness yang diverifikasi terhadap `archive-cutoff-trust-bundle.v1`. EM6 berbeda: evidence package hash-locked ke immutable DB metadata/manifest/chains, bukan owner-signed boundary artifact.

| Artifact | Producer authoritative | Consumer authoritative | Schema/version | Signature/CAS binding | Fail-closed behavior |
|---|---|---|---|---|---|
| boundary manifest | WS-03b/c lane 20 builder setelah validation pass | WS-03d copy executor/verifier, WS-03e router/projection verifier, closure attestation, independent verifier/owner packet | `kasir-sendiri.archive-cutoff-boundary-manifest.v1` | canonical content id + Ed25519 domain-separated signature + trust bundle; artifact refs content-addressed | absent/mismatch/wrong environment/signature invalid => production seal/crossing/signing STOP; fixture hanya tagged fixture |
| baseline artifact | WS-03b/c lane 20 baseline derivation | WS-03d verifier/copy correctness, WS-03e baseline reconstruction, independent verifier | `copyforward-baseline-artifact.v1`; `baseline-artifact.v1` bukan schema reader sah | content-addressed artifact + trust envelope/boundary refs; includes oracle/effect algebra/source boundary refs | absent/unsigned/version mismatch/grain incomplete/oracle missing/source binding mismatch => production-shaped seal/crossing fail |
| baseline membership oracle manifest + rows | WS-03b/c lane 20 | WS-03d partition/verifier, independent oracle verifier; WS-03e indirectly through baseline/partition evidence | `copyforward-baseline-membership-oracle-manifest.v1` + `copyforward-baseline-membership-oracle-rows.v1.jsonl` | rows JSONL streaming digest; manifest content id/signature binds row digest/count/disposition schema | absent/incomplete/count/digest mismatch/disposition unknown => baseline effect classification invalid; copy seal STOP |
| copyforward selection matrix | WS-03d lane 21 generator sebagai derived executable binding terhadap WS-03b/c registry + schema/snapshot | WS-03d planner/executor/verifier; audit evidence for boundary/consumer review | `copyforward-selection-matrix.v1` | content digest in copy plan/session/final evidence; envelope signed pada export final | registry/schema/snapshot/hash mismatch or unknown table/predicate/resolver => engine fail-closed |
| row partition manifest | WS-03d lane 21 finalization | WS-03e exactly-once federation, boundary-aware EM6/EM7/exact migration, independent verifier, closure evidence | `copyforward-row-partition-manifest.v1.jsonl` plus `copyforward-archive-only-complement.v1` | row-level canonical JSONL digest + signed envelope; bound to selection matrix/schema/snapshot/baseline oracle | absent/mismatch/partition enum unknown/complement incomplete => sealed target tidak eligible; crossing fail |
| movement ordinal manifest | semantic ordering proof WS-03b/c; final signed publication WS-03d lane 21 | WS-03e inventory valuation/kartu stok/opname; exact runtime allocator/final migration owner | `copyforward-movement-ordinal-manifest.v1` | mapping key→dense ordinal digest + signed envelope; bound to snapshot/key-highwater registry | absent/gap/reuse/collision/allocator proof missing => inventory/kartu/opname crossing STOP; first post-cutover movement write tidak boleh terjadi |
| logical lineage companion | WS-03d lane 21 finalization | WS-03e exactly-once/detail provenance, exact mutation/lineage migration, verifier | `copyforward-logical-lineage-companion.v1` | canonical content id + signed envelope; one-to-one count/digest equality with row partition manifest | missing/extra/mismatch lineage => crossing detail/export fail-closed |
| `_cf_session` + exported control evidence | WS-03d copy engine control plane in shadow target; exported before `_cf_*` cleanup | copy recovery/finalization, final evidence verifier, migration execution evidence, closure attestation; WS-03e hanya consumes digest/binding, not live table | SQLite control row governed by `control_schema_version`; exported evidence canonical within final control export | live table mutable during run, therefore not trust anchor; final export content digest/signature bound into finalization journal/manifest | mismatch binding => resume/finalization fail; missing export => cleanup/seal invalid; workspace loss pre-commit => discard/reverify per recovery state |
| EM6 evidence package/sidecars | WS-02/EM6 streaming migration | EM7 structural gate, streaming verifier, backup/audit package, closure attestation, owner/operator evidence | `jsonl-gzip-chunked-v1`, `em6-input-inventory/v1`, `em6-conversion-spec/v1`, `em6-execution-contract/v1`, manifest v1 | immutable DB metadata hash-lock + manifest hash + logical/artifact chains + whole-payload hash; relocation sidecar chain-of-custody | missing/corrupt chunk/sidecar/chain/algorithm/binding => EM7/verifier fail; no silent fallback; production closure requires streaming mode |

Dua artifact downstream assumptions yang sebelumnya implicit sekarang wajib explicit: logical lineage companion dan movement ordinal manifest. Keduanya production hard input untuk federated/exact lineage, tetapi dapat dibangun sebagai synthetic fixture lebih awal.

## 4. `_cf_session` binding consistency

`_cf_session` adalah mutable control-plane row selama copy berjalan. Ia bukan signed trust anchor. Trust anchor adalah export evidence final yang hash-bound ke finalization journal/manifest. Namun field/semantics live row dan export harus sama.

Binding canonical:

| Field group | Required content exact |
|---|---|
| control identity | `control_schema_version`, `session_id`, state machine state, recovery/finalization journal head digest |
| source schema | `source_schema_descriptor_ref`, `source_schema_hash`, object SQL digest/migration-chain labels sesuai `CF-SCHEMA-NORM-1` |
| target schema | `target_migration_load_inventory_hash`, `expected_final_inventory_hash`; artinya final target schema inventory setelah trigger restore/cleanup, **bukan** digest economic baseline artifact |
| snapshot identity | installation/database instance/snapshot/content digest, read-only proof ref, freeze/fencing refs |
| boundary refs | boundary candidate/manifest content id+digest, archive identity, freeze identity |
| temporal cutoff | `E0`, `B0`, `businessTimezone`, timezone database version, compiler version+digest, explicit fixture/rehearsal mode tag bila non-midnight |
| physical boundaries | `P0` digest per vector dan `H` digest per vector; never scalar shorthand |
| classifier/partition registry | registry schema/version/content digest, canonicalization suite version/digest, partition enum version, selection algorithm version |
| plan/config | selection matrix digest, closure plan digest, dependency graph digest, copy plan digest, resolver inventory digest, mutable matrix digest |
| baseline binding | `copyforward-baseline-artifact.v1` content id+digest, membership oracle manifest/rows refs+digests, effect algebra ref |
| owner approval | implementation/copy-handling approval refs, owner decision refs, witness/trust bundle refs |
| runtime/build | application/git/conversion/copy-engine versions, schema/app versions, environment mode |

Boundary/copy-forward/federated consumers harus memakai digest export, bukan asumsi live table. Federated tidak membaca `_cf_session` operational; ia memverifikasi bahwa artifact final/provenance digest cocok. Boundary closure attestation dapat mereferensikan migration execution evidence digest yang mencakup export ini.

## 5. Sequencing non-circular

### 5.1 Yang boleh dibangun sebelum upstream artifact nyata

Selama owner freeze lane terkait dibuka, implementation boleh membangun dan mengetes sebagai fixture/contract oracle:

- canonicalization suite, timezone compiler, schema descriptor, typed boundary fixtures;
- partition/closure registry parser, pure partition oracle, closure fixtures;
- baseline derivation algorithms dan membership oracle writer/reader pada synthetic signed fixtures;
- copy-forward engine planner/executor/verifier terhadap synthetic snapshot/artifact fixtures;
- movement ordinal/logical lineage writers/readers dan negative tests;
- federated projection builder, router, independent full-history oracle, export/audit machinery terhadap synthetic artifact chain;
- EM6 streaming engine pada legacy-shaped fixtures dan boundary-aware consumer contract tests;
- scale/memory/crash/performance harness berlabel synthetic/fixture/rehearsal.

Output tersebut bukan production artifact, bukan production seal, dan tidak boleh dipakai untuk production signing. Environment tag wajib explicit (`fixture`/`rehearsal`/`production`).

### 5.2 STOP keras untuk production-shaped seal

Production-shaped seal/artifact signing STOP bila salah satu belum ada:

1. owner dispatch/domain gates yang relevan belum tertulis;
2. trusted fingerprint/custody/witness evidence tidak tersedia;
3. freeze writer-stop/fencing/read-only substrate proof tidak sah;
4. schema descriptor/canonicalization/registry hash tidak cocok;
5. signed/content-valid baseline artifact + membership oracle rows/manifest tidak ada atau tidak cocok dengan `P0`;
6. boundary candidate tidak content-complete atau environment salah;
7. row partition/lineage/ordinal artifacts tidak reconcile;
8. EM6 production mode bukan streaming evidence valid;
9. synthetic fixture disajikan sebagai production artifact;
10. bridge readiness evidence production-shaped rehearsal belum ada untuk pre-signing gate;
11. bridge production evidence aktual belum ada untuk operational cutover/closure attestation.

### 5.3 Urutan realistis

```text
0. Cross-design reconciliation ini dijadikan contract reading bersama.
1. WS-01 implementation + streaming/count/hash/accessor amendment selesai/terratifikasi.
2. WS-02/EM6 implementation streaming dimulai hanya setelah WS-01 precondition itu.
   Secara paralel, bila owner membuka scope, WS-03b/c/d/e boleh membangun contract/oracle/fixture implementation.
3. WS-03b/c implementation menghasilkan canonicalization/timezone/schema/registry/baseline/oracle/ordering-proof machinery.
4. WS-03d implementation menghasilkan copy planner/executor/verifier/finalization/artifacts terhadap fixtures.
5. WS-03e implementation menghasilkan projection/router/report/export/audit/performance terhadap synthetic artifact chain.
6. WS-04 rehearsal production-copy:
   a. freeze rehearsal snapshot;
   b. build/verify baseline artifact + membership oracle + ordering proof;
   c. assemble candidate boundary payload;
   d. execute copy-forward rehearsal; publish partition/lineage/ordinal/final evidence;
   e. run EM6 streaming/EM7 chain pada rehearsal target;
   f. build projection + bridge readiness evidence production-shaped;
   g. measure scale/memory/disk/final-lock/report performance.
7. Owner menilai rehearsal evidence dan mengisi/menolak domain/numeric/production gates.
8. Production freeze/cutover hanya setelah owner/program gates:
   a. freeze production snapshot;
   b. build/verify production baseline/oracle/copy artifacts;
   c. sign pre-cutover boundary manifest setelah semantic validation + readiness evidence;
   d. execute production copy-forward/EM6/EM7 dan first-write allocator proof;
   e. build bridge production evidence pada production snapshot/copy;
   f. operational cutover decision owner;
   g. post-cutover closure attestation.
9. Production migration GO tetap keputusan owner/program setelah WS-04 dan seluruh gate; tidak ada lane yang mengklaim GO sendiri.
```

Resolusi circularity: production-specific bridge evidence tidak mungkin menjadi input pre-cutover signed boundary manifest. Karena itu gate dipisah: readiness evidence pre-signing, production evidence post-copy/pre-operational-cutover.

## 6. Register gate bernomor lintas desain

Kelas:

- **OWNER** — keputusan bisnis/teknis yang hanya Patrick/owner dapat memutuskan;
- **OP-EVIDENCE** — evidence operational/custody yang harus disediakan owner/operator, bukan keputusan desain agent;
- **IMPL-GATE** — precondition implementation/artifact yang harus dipenuhi lane;
- **PROD-GATE** — gate rehearsal/production sebelum cutover/GO.

Register ini dedupe lintas dokumen tanpa menghapus gate asli. Lane prompts tetap memuat precondition dispatch masing-masing; register menunjuk canonical grouping dan authoritative source.

| ID | Kelas | Gate canonical | Sumber authoritative/dedupe |
|---|---|---|---|
| XG-01 | OWNER | Pembukaan freeze implementation dan sequencing tertulis untuk setiap lane WS-01/WS-02/WS-03b/c/WS-03d/WS-03e. Ini grouping dispatch gates, bukan penghapusan precondition lane. | lane prompts 18/19/20/21; program R2 |
| XG-02 | OWNER | WS-01 approval: unified exact moving-average cost, freeze dibuka sempit, rehearsal/runbook exact-money diulang. | WS-01 §2/§3 |
| XG-03 | IMPL-GATE | WS-01 streaming/count/hash/accessor contract selesai/terratifikasi sebelum coding WS-02. | EM6 R3-08; WS-01 §12.1 amended |
| XG-04 | OWNER | Ratifikasi EM6 R3: initial scan-validation checksum, persistent fence/writer-stop boundary, sidecar/trust chain, WS-01 coupling; dispatch WS-02. | EM6 amendments G-R3-A/B |
| XG-05 | OP-EVIDENCE | Writer-stop/deployment-controller evidence untuk preflight, resume/crash gap, pre-final. | EM6 R3-04/G-R3-C |
| XG-06 | OWNER+OP-EVIDENCE | EM6 workspace/archive/sidecar retention, evidence package contents, relocation chain-of-custody, cleanup policy. | EM6 G-R3-D/R3-09 |
| XG-07 | PROD-GATE+OWNER | Numeric thresholds final write-lock/WAL/checkpoint/rollback/window slack setelah measurement 100k–1M dan production-copy rehearsal. | EM6 G-R3-E |
| XG-08 | OWNER | ODG-COST inventory cost semantics: company-wide authority + location decomposition vs per-location authority. | boundary ODG-COST; baseline design |
| XG-09 | OWNER | ODG-RET returnable-sale strategy: federated resolver/capsule/max-age/full-copy threshold. | boundary ODG-RET; copy-forward owner decision 7 |
| XG-10 | OWNER | ODG-OPN active opname straddling cutoff. | boundary ODG-OPN; copy-forward owner decision 8 |
| XG-11 | OWNER | ODG-CASH cash session atomicity/stale open sessions. | boundary ODG-CASH; copy-forward owner decision 9 |
| XG-12 | OWNER | ODG-FRD fraud scan coverage vs quarantined tail vs federated equivalence. | boundary ODG-FRD; copy-forward owner decision 10 |
| XG-13 | OWNER | ODG-CLR clearing unresolved tail policy. | boundary ODG-CLR |
| XG-14 | OWNER | Auth sessions/pairing codes copy disposition. | copy-forward owner decision 1 |
| XG-15 | OWNER | Backup key epochs/config reuse vs rotation post-cutover. | copy-forward owner decision 2 |
| XG-16 | OWNER+OP-EVIDENCE | Approved artifact root/path ceiling/filesystem behavior untuk evidence/copy packages. | copy-forward owner decision 3 |
| XG-17 | OWNER+OP-EVIDENCE | Retention/encryption/destruction policy untuk production copies/evidence; dedupe dengan EM6 packaging bila owner memilih satu policy global, tetapi artifact family tetap dicatat terpisah. | copy-forward owner decision 4; EM6 G-R3-D |
| XG-18 | OWNER | Freeze/closeout time budget plus closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds berdasarkan rehearsal. | copy-forward owner decisions 5+11 digabung karena satu tradeoff freeze/time/copy volume |
| XG-19 | OWNER+IMPL-GATE | Runtime ownership/remediation untuk global idempotency registry, rowid/highwater allocator, first-write no-reuse proof. | copy-forward owner decision 6; federated OG-FB-02/06 |
| XG-20 | OWNER | Future/postdated/malformed business-date entity policy dan archive-object attachment access strategy. | copy-forward owner decision 12; federated OD backdate/postdate diratifikasi sebagai consumption semantics, bukan policy upstream baru |
| XG-21 | OWNER | Ratifikasi federated OD-1..OD-6/R3: historical as-of scope, timezone, export authority, ownership physical/lineage, quarantine conservative, CAS/restore posture, knowledge/application-order semantics, `E0` equality. | federated OG-FB-01 |
| XG-22 | OWNER+IMPL-GATE | Authorization exact DB mutation/lineage migration: `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, ordinal allocator, write-path coverage. | federated OG-FB-06 |
| XG-23 | OWNER+OP-EVIDENCE | CAS/backup operational acceptance: replication quorum, degraded policy, verification interval, owner-chosen restore window, drill evidence. | federated OG-FB-07 |
| XG-24 | OWNER | Product/UI provenance labels/copy acceptance bila UI masuk scope. | federated OG-FB-08 |
| XG-25 | OP-EVIDENCE | Signing key custody, trusted fingerprint external, witness transcript, key epoch monotonicity/rotation/compromise evidence. | boundary trust bundle ABR2-09 |
| XG-26 | IMPL-GATE | Artifact upstream implementation-complete: boundary candidate, baseline/oracle, copy partition/lineage/ordinal, projection contract, EM6 streaming compatibility. Fixture boleh dulu; production artifact sesuai sequencing §5. | lane prompts 19/20/21; matrix §3 |
| XG-27 | PROD-GATE | WS-04 rehearsal production-copy lengkap: scale/memory/disk/crash/final-lock/bridge/EM6/chain evidence. | program R2; semua lane acceptance |
| XG-28 | PROD-GATE+OWNER | Production migration/cutover GO. Hanya owner/program decision setelah XG-01..XG-27 relevan terpenuhi. Tidak ada lane yang boleh mengklaim GO. | program R2; EM6 G-R3-F; semua out-of-scope lane |

## 7. Contradiction register

Status “resolved-doc” berarti kontrak dokumen sudah diamendemen pada lane ini. Ia bukan klaim implementation ada.

| ID | Contradiction/ambiguity found | Resolution exact | Amended file/section | Residual risk | Next gate |
|---|---|---|---|---|---|
| C-01 | Archive memakai bare `T0`/`T0Utc`; copy-forward R3 melarang bare `T0`; federated memakai `T0econUtc`/`E0`. | `E0` canonical; `T0econUtc` wire alias exact; `T0`/`T0Utc` legacy alias only. Archive design/lane 20 spelling canonicalized. | archive design §0A + body; lane 20; federated §0A/§2.1; lane 19 | Dokumen review lama tetap historis dan tidak boleh dijadikan contract baru. | implementation |
| C-02 | `H` kadang terbaca scalar highwater/timestamp; padahal final freeze boundary typed vector per table. | `H={H_T}` typed vector; `P0={P0_T}`; `H.utc` observational only. Domain highwaters diberi qualifier. | archive §0A; copy-forward §0A/§11.1; federated §0A | Implementer bisa salah membaca prose lama `H`; lane prompts harus menunjuk reconciliation. | implementation |
| C-03 | `baseline-artifact.v1` vs `copyforward-baseline-artifact.v1` reader contract divergen. | Satu schema reader sah: `copyforward-baseline-artifact.v1`; spelling lama shorthand invalid. | copy-forward §0A/§20.6/§21.2/§21.5; archive §0A; lane 21 | Artifact experimental lama invalid/quarantine; tidak ada migration compatibility gratis. | implementation |
| C-04 | Archive baseline design tidak menamai row-level baseline membership oracle yang diwajibkan copy-forward R3. | WS-03c wajib memproduksi oracle manifest+rows JSONL; copy production-shaped seal fail tanpa pair. | archive §0A; lane 20 objective; matrix §3 | Effect algebra implementation masih harus dibuktikan executable. | implementation |
| C-05 | `COPY_FORWARD_ACTIVITY` tampak seperti partition output di mapping lama, sedangkan federated-v2 melarangnya. | Label compatibility/read-model only; authoritative partition tetap upstream enum; federated-v2 pass-through. | copy-forward §0A; federated §0A; lane 19 | Consumer lama perlu translation versioned; unversioned consumer fail. | implementation |
| C-06 | `EXACT_NEW` bisa dikira upstream partition padahal row tidak ada pada `S_final`. | `EXACT_NEW` exact-side only melalui mutation ledger/lineage. | federated §0A; partition canon §2.2 | Runtime lineage migration belum ada; first-write proof downstream. | owner+implementation |
| C-07 | Movement ordinal manifest diminta federated tetapi copy-forward design/lane tidak memproduksi explicit artifact. | WS-03c produces semantic ordering proof; WS-03d finalizes/signs `copyforward-movement-ordinal-manifest.v1`; runtime allocator proof downstream. | copy-forward §0A/§21.5; lane 21; federated §0A | Allocator ownership/first-write enforcement belum diputuskan. | XG-19 |
| C-08 | Logical lineage companion diminta federated tetapi tidak ada schema/producer di copy-forward contract-pack. | `copyforward-logical-lineage-companion.v1` wajib, one-to-one dengan row partition manifest. | copy-forward §0A/§21.5; lane 21 | Implementation schema detail masih harus golden-tested. | implementation |
| C-09 | `_cf_session` “final baseline inventory hash” ambigu antara schema inventory dan economic baseline artifact. | Canonical field `expected_final_inventory_hash` = final target schema inventory; economic baseline hanya `baselineArtifactHash/ref`. | copy-forward §0A/§11.1 | Prose lama mungkin masih memakai kata baseline; reader wajib interpretasi §0A. | implementation |
| C-10 | Boundary production signing meminta bridge evidence, tetapi bridge membutuhkan signed/copy artifacts: circular. | Split readiness evidence pre-signing vs production evidence post-copy/pre-cutover/closure. | archive §0A; federated §0A; sequencing §5 | Owner harus menerima readiness evidence sebagai validation gate; production evidence tetap keras. | owner+rehearsal |
| C-11 | WS-01 §12.1 masih menyebut per-row map lookup memory-bounded; EM6 R3-08 melarang `ReadonlyMap` production path. | WS-01 production interface streaming/count/hash/accessor; 1 MiB input budget only. | WS-01 §12.1 | WS-01 amendment implementation belum selesai; WS-02 tetap blocked. | XG-03 |
| C-12 | Owner gates returnable/opname/cash/fraud/clearing diduplikasi boundary dan copy-forward dengan wording berbeda. | Canonical boundary ODG names retained; copy-forward entries treated as downstream restatements, not separate decisions. | register §6 XG-09..XG-13 | Owner packet must cite canonical IDs and chosen option digest. | owner |
| C-13 | Closure inflation dan freeze budget tercatat dua copy-forward decisions terpisah padahal tradeoff sama. | Digabung sebagai XG-18 tanpa menghapus measurement requirements. | register §6 | Numeric thresholds belum ada sebelum rehearsal. | owner+rehearsal |
| C-14 | Federated ratifies backdate/postdate semantics while copy-forward owner decision owns future/postdated policy. | Bridge ratification is consumption semantics only; upstream entity policy remains XG-20. | register §6; federated §0A | Potential owner packet ambiguity; worksheet must separate policy vs reporting semantics. | owner |
| C-15 | Selection matrix dapat tampak semantic authority kedua di samping partition/closure registry. | Registry WS-03b/c sole semantic authority; selection matrix WS-03d derived executable binding. | archive §0A; matrix §3 | Hash equality tests mandatory; drift fail-closed. | implementation |
| C-16 | `_cf_session` live mutable control row could be mistaken as signed evidence anchor. | Live row for recovery only; final exported control evidence hash-bound into journal/manifest. | copy-forward §0A/§11.1; binding §4 | Cleanup before verified export invalidates seal; recovery drills needed. | implementation+rehearsal |
| C-17 | EM6 evidence uses hash locks, boundary artifacts use signatures; prose can conflate trust models. | Matrix states separate binding: EM6 immutable DB hash/chains; boundary/copy owner trust envelope. | matrix §3 | Backup/package omission remains operational risk. | OP-EVIDENCE XG-06/XG-25 |
| C-18 | Lane 19 precondition can read as hard upstream artifact requirement even for fixture/oracle phase. | Fixture/contract/oracle explicitly allowed before upstream artifacts; production-shaped crossing STOP without real artifacts. | federated §0A; sequencing §5 | Lane dispatcher must label scope correctly to avoid false production evidence. | implementation routing |
| C-19 | Archive-only complement may be count/digest-only, but bridge needs row-level exact set-difference for report facts. | Complement valid only if sufficient for verifier/federated derivation; otherwise row-level complement stream required or fail. | partition canon §2.1; matrix §3 | Large archive tails may increase artifact size; measure in rehearsal. | rehearsal |
| C-20 | Production bridge evidence in boundary design could mean rehearsal capability or production data validation. | Both exist but different gates; names fixed as readiness vs production evidence. | archive §0A; federated §0A | Evidence manifests must use distinct type/environment tags to prevent substitution. | implementation+rehearsal |

## 8. Residual risks yang tidak ditutup dokumen ini

1. Semua implementation masih frozen dan belum membuktikan contract executable.
2. Artifact production nyata belum ada; fixture synthetic tidak menggantikannya.
3. WS-04 rehearsal production-copy belum ada; scale/memory/disk/final-lock/performance thresholds belum dapat owner-ratified.
4. Runtime allocator/idempotency enforcement belum diputuskan/dibuktikan.
5. Exact DB lineage/mutation migration belum authorized/implemented.
6. Signing custody/witness/trust bundle evidence belum tersedia sebagai operational packet.
7. EM7+ production-scale tetap open downstream walau EM6 streaming berhasil.
8. Production migration GO belum diberikan dan tidak boleh disimpulkan dari dokumen ini.

## 9. Verification lane docs-only

Run pertama pada worktree fresh gagal environmental sebelum typecheck/test berjalan karena dependency belum terinstall:

```text
npm run verify
> tsc --noEmit
'tsc' is not recognized as an internal or external command,
operable program or batch file.
exit 1
```

Remediasi environment mengikuti preseden docs-only lanes: `npm ci --ignore-scripts`. Output: 27 packages ditambahkan, 28 packages diaudit, 0 vulnerabilities. Perintah ini hanya membuat `node_modules/` lokal; `package.json` dan `package-lock.json` tidak berubah.

Run final setelah remediasi:

```text
npm run verify
npm run typecheck                 PASS (tsc --noEmit)
npm run check:exact-money-static  PASS (hanya baselined debt existing)
npm test                          PASS
tests 1941
suites 0
pass 1941
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 43855.6166
exit 0
```

`git diff --check` juga exit 0. Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation WS-01/WS-02/WS-03b/c/d/e dan bukan production readiness evidence.
