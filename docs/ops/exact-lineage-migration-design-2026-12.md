# Desain XG-22: exact DB mutation/lineage migration contract — 2026-12

Tanggal: 2026-12
Lane: `plan-exact-lineage-migration-contract`
Status: **design/docs-only contract; implementation freeze tetap tertutup; bukan owner authorization; bukan implementation-ready claim; bukan production GO**
Scope lane ini: hanya dokumen desain, lane prompt, dan review contract yang diberi mandat. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority, precedence, dan batas keputusan

Dokumen ini adalah contract downstream untuk gate lintas desain **XG-22** pada `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`. Ia menurunkan, bukan menggantikan, kontrak berikut:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — cross-design authority untuk temporal lexicon, artifact matrix, sequencing, dan gate register.
2. `docs/ops/federated-reporting-bridge-design-2026-12.md` — consumer contract authoritative untuk `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, `EXACT_NEW`, exact epoch, canonical identity/hash, dan audit chain.
3. `docs/reviews/federated-bridge-amendments-r3-2026-12.md` — residual gate OG-FB-06 yang dinormakan lintas desain sebagai XG-22.
4. `docs/ops/copy-forward-engine-design-2026-12.md` section 21 — producer contract untuk row partition manifest, logical lineage companion, movement ordinal manifest, key/highwater handoff, finalization evidence, dan trust envelope.
5. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` — boundary/baseline/trust/freeze evidence.

Aturan precedence:

- Owner decision tertulis dan program R2 tetap di atas dokumen ini.
- Lane prompt adalah dispatch instruction, bukan semantic authority. Bila lane prompt dan dokumen ini bertentangan, dokumen ini menang sampai ada amendment versioned.
- Bila dokumen ini bertentangan dengan cross-design reconciliation, implementation STOP dan minta amendment lintas workstream.
- Dokumen ini **tidak memutuskan** owner authorization XG-22, tidak memutuskan remediation ownership XG-19, tidak membuka freeze implementation, tidak memberi operational cutover GO, dan tidak memberi production migration GO.
- Semua artifact production-shaped wajib environment-tagged. Fixture/rehearsal tidak pernah boleh disajikan sebagai production evidence.

## 1. Masalah yang ditutup

Federated bridge membutuhkan exact operational DB yang dapat membuktikan, secara append-only dan recomputeable:

1. kapan mutation post-cutover committed (`federation_mutation_ledger.sequence` sebagai exact epoch);
2. logical identity dan provenance setiap serving fact (`federation_lineage`);
3. kelanjutan audit chain archive-terminal → exact-genesis → event post-genesis (`federation_audit_chain`);
4. ordinal movement exact dimulai tepat pada `N+1` setelah `copyforward-movement-ordinal-manifest.v1` highwater `N`;
5. write pertama tidak reuse key/ordinal/logical identity;
6. write-path report-relevant tidak dapat bypass ledger/lineage/audit chain;
7. migration-time lineage tidak tercampur dengan runtime post-cutover lineage;
8. migration/activation hanya berjalan melalui authorization artifact yang sah dan tidak pernah melalui interpretasi operator ad hoc.

Tanpa contract ini, exact leg bridge tidak punya epoch trustworthy, `EXACT_NEW` tidak dapat dibedakan dari copy-forward rows, audit post-genesis tidak dapat diverifikasi, dan inventory/stock-card/opname crossing tidak dapat membuktikan ordinal continuity.

## 2. Vocabulary dan dua fase lineage yang wajib dipisah

### 2.1 Canon yang dipakai tanpa variasi

- `E0 == T0econUtc`: economic/business-effect cutoff UTC integer microseconds.
- `B0`: business-date ordinal dalam `businessTimezone` production `Asia/Jakarta` kecuali owner temporal amendment tertulis.
- `P0={P0_T}`: physical baseline-input membership boundary per table.
- `H={H_T}`: final freeze membership/ownership boundary per table; bukan scalar dan bukan timestamp bisnis.
- `S_final`: frozen snapshot final yang menjadi input copy-forward.
- `N`: highwater dense ordinal pada `copyforward-movement-ordinal-manifest.v1` untuk archive-source movement rows `1..N`.
- `EXACT_NEW`: **bukan** upstream migration partition. Ia hanya origin class untuk logical fact yang pertama kali ditulis runtime exact setelah migration genesis dan setelah runtime enablement yang sah.

### 2.2 Migration-time lineage

Migration-time lineage adalah pemasangan provenance untuk rows yang sudah physically copied dari legacy/source ke exact target oleh copy-forward. Karakteristik wajib:

- sumber authoritative adalah signed `copyforward-logical-lineage-companion.v1` plus row partition manifest/key registry yang hash-cocok;
- partition class hanya `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, atau `REJECT_QUARANTINED` bila row itu memang physically copied;
- `ARCHIVE_ONLY_DETAIL` dilarang hadir sebagai exact DB lineage karena row authoritative tidak ada di exact DB;
- seluruh row migration-time memakai `install_mode='MIGRATION_COPY'` dan `created_mutation_sequence=1`, yaitu genesis ledger row;
- tidak ada migration-time lineage row yang boleh memakai `EXACT_NEW`;
- tidak ada per-row mutation ledger entries untuk setiap copied row. Membuat ledger row per copied row akan memutasi arti exact epoch dan secara salah menyatakan rows lama sebagai runtime post-cutover writes. Ledger migration-time yang sah hanya genesis/control attestation minimum yang didefinisikan dokumen ini.

### 2.3 Runtime post-cutover lineage

Runtime post-cutover lineage adalah provenance untuk logical facts yang dibuat/diperbarui oleh application runtime setelah exact DB diaktifkan. Karakteristik wajib:

- setiap committed report-relevant mutation menghasilkan ledger row atomically dalam transaksi SQLite yang sama dengan business write;
- ledger sequence dimulai setelah genesis: runtime pertama adalah `sequence>1`;
- logical fact baru memakai `partition_class='EXACT_NEW'`, `install_mode='RUNTIME'`, `original_source_identity_json=NULL`;
- correction/reversal adalah logical fact baru dengan `lineage_parent_identity` menunjuk parent; parent tidak diubah;
- mutable entity/reference lifecycle boleh menghasilkan ledger rows tambahan untuk logical identity yang sama, tetapi `federation_lineage` tetap satu row per physical row dan `created_mutation_sequence` tetap first install runtime row;
- rollback tidak menghasilkan committed business row, ledger row, lineage row, allocator advance, atau audit-chain row.

### 2.4 Migration-time audit vs runtime audit

Audit exact genesis adalah migration-time attestation pada chain segment exact, tetapi ia bukan operational business mutation. Ia memakai `mutation_sequence=1` dan boundary lineage artifact refs. Audit operational/runtime post-cutover selalu `mutation_sequence>1`. Perbedaan ini harus terlihat dari `federation_mutation_ledger.mutation_class` dan oracle output, bukan hanya dari timestamp.

## 3. Input artifact hard gate

Migration installer dan runtime activation verifier wajib memvalidasi artifact berikut sebelum DDL/DML data atau write runtime pertama. Absence, wrong version, wrong environment, wrong installation/snapshot, hash/signature mismatch, atau trust-chain invalid => fail-closed.

| Artifact/input | Producer authoritative | Konsumsi exact lineage | Hard requirement |
|---|---|---|---|
| boundary manifest | WS-03b/c | `boundaryManifestSha256`, `E0/B0`, owner decision refs, environment/installation binding | signed/content-valid; environment exact |
| `copyforward-baseline-artifact.v1` | WS-03b/c | baseline continuity digest dan typed grain refs | schema/version/grain/equation digest valid |
| baseline membership oracle manifest+rows | WS-03b/c | represented/late-backdated semantics | pair content-addressed; count/digest reconcile |
| `copyforward-row-partition-manifest.v1(.jsonl)` | WS-03d | physical copy universe, partition class, reason codes | signed, one-to-one exact dengan lineage companion |
| `copyforward-logical-lineage-companion.v1` | WS-03d | migration-time lineage rows | signed, count/digest equality dengan partition manifest, no missing/extra/mismatch |
| `copyforward-movement-ordinal-manifest.v1` | WS-03c proof + WS-03d publication | highwater `N`, mapping density proof | dense `1..N`, signed, bound to same snapshot/key registry |
| key/highwater/idempotency handoff | WS-03d | first-write no-reuse universe | complete for report-relevant tables; unknown table fail |
| canonical partition/closure registry + schema descriptor | WS-03b/c | table/key/CFRVE-1/type/collation semantics | hash equal across boundary/copy/projection/exact input |
| archive terminal audit digest/attestation | WS-03b/c/projection evidence | predecessor digest exact chain pertama | explicit; fixture boleh zeros hanya environment fixture |
| trust bundle/witness/custody evidence | owner/operator evidence | signature verification | external fingerprint/custody valid; no private key in artifact/db/log |
| `exact-federation-writepath-registry.v1` | exact runtime/migration lane setelah owner scope | write coverage universe | machine schema valid; unknown write/table fail-closed |
| `exact-federation-migration-input.v1` | exact migration lane | immutable technical input bundle | content digest menjadi `migrationArtifactSha256` genesis |
| `exact-federation-migration-authorization.v1` | owner/owner-delegated signing authority | permission to execute controlled migration | external signed authorization; bukan operational cutover approval |

`exact-federation-migration-input.v1` adalah immutable technical bundle sebelum genesis. Ia memuat artifact refs/digests di atas, target schema descriptor, migration implementation commit/package digest, write-path registry digest, environment, installation/database instance refs, migration algorithm version, dan fixture/rehearsal/production tag. Digest content bundle inilah yang dipakai sebagai `migrationArtifactSha256` dalam formula `exactGenesisDigest`. Ini adalah amendment interpretasi anti-circular `XL-AM-01`: final migration report tidak dapat menjadi input genesis karena report itu baru ada setelah genesis. Final report kemudian wajib commit kembali ke input digest yang sama.

## 4. Logical DDL executable minimum

Semua digest lowercase hex 64. Timestamp internal SQLite integer microseconds UTC. JSON canonical memakai `report-federation-canonical-json-sha256-v1`; tidak ada IEEE float semantic. DDL berikut logical minimum; implementation boleh menambah index/columns additive yang tidak mengurangi invariant, tetapi tidak boleh menghapus constraint atau mengubah meaning.

### 4.1 `federation_mutation_ledger`

```sql
CREATE TABLE federation_mutation_ledger(
  sequence INTEGER PRIMARY KEY CHECK(sequence>0),
  mutation_instance_digest TEXT NOT NULL UNIQUE CHECK(length(mutation_instance_digest)=64),
  commit_group_digest TEXT NOT NULL CHECK(length(commit_group_digest)=64),
  commit_group_nonce TEXT NOT NULL CHECK(length(commit_group_nonce)=64),
  intra_commit_order INTEGER NOT NULL CHECK(intra_commit_order>0),
  committed_at_utc_micros INTEGER NOT NULL,
  mutation_class TEXT NOT NULL CHECK(mutation_class IN('MIGRATION_TIME','RUNTIME_POST_CUTOVER')),
  mutation_kind TEXT NOT NULL CHECK(mutation_kind IN(
    'FEDERATION_GENESIS','DOMAIN_FACT','DOMAIN_LIFECYCLE','REFERENCE_SNAPSHOT','AUDIT_EVENT'
  )),
  table_name TEXT NOT NULL,
  primary_key_sha256 TEXT NOT NULL CHECK(length(primary_key_sha256)=64),
  logical_fact_identity TEXT NOT NULL,
  lineage_parent_identity TEXT NULL,
  economic_at_utc_micros INTEGER NULL,
  posted_at_utc_micros INTEGER NULL,
  movement_ordinal INTEGER NULL CHECK(movement_ordinal IS NULL OR movement_ordinal>0),
  payload_digest TEXT NOT NULL CHECK(length(payload_digest)=64),
  actor_id TEXT NULL,
  device_id TEXT NULL,
  session_id TEXT NULL,
  location_id TEXT NULL,
  write_path_id TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  environment TEXT NOT NULL CHECK(environment IN('fixture','rehearsal','production')),
  row_digest TEXT NOT NULL CHECK(length(row_digest)=64),
  CHECK(
    (sequence=1 AND mutation_class='MIGRATION_TIME' AND mutation_kind='FEDERATION_GENESIS'
     AND table_name='_federation')
    OR
    (sequence>1 AND mutation_class='RUNTIME_POST_CUTOVER' AND mutation_kind<>'FEDERATION_GENESIS')
  )
) STRICT;
CREATE UNIQUE INDEX federation_mutation_ledger_movement_ordinal_uq
  ON federation_mutation_ledger(movement_ordinal) WHERE movement_ordinal IS NOT NULL;
CREATE INDEX federation_mutation_ledger_fact_idx
  ON federation_mutation_ledger(logical_fact_identity,sequence);
CREATE INDEX federation_mutation_ledger_table_key_idx
  ON federation_mutation_ledger(table_name,primary_key_sha256,sequence);
CREATE UNIQUE INDEX federation_mutation_ledger_commit_uq
  ON federation_mutation_ledger(commit_group_digest,intra_commit_order);
```

Invariant ledger:

1. `sequence=1` reserved untuk `FEDERATION_GENESIS`; row runtime pertama `sequence>1`.
2. Sequence allocation exact: di dalam `BEGIN IMMEDIATE` transaction yang sama, composer membaca `COALESCE(MAX(sequence),0)+1` dari ledger, lalu memakai nilai itu dan increment lokal untuk setiap ledger row dalam commit. Nilai tidak boleh dibaca/dialokasikan di luar write transaction atau diekspos sebelum commit. SQLite write serialization membuat committed `sequence` sama dengan commit order. Rollback tidak menghasilkan gap committed.
3. Committed sequences dense `1..MAX(sequence)` pada oracle verification. Gap committed adalah corruption, bukan retry normal.
4. Satu business SQLite transaction dapat memuat beberapa logical facts. Semuanya berbagi `commit_group_digest` yang sama dan mempunyai `intra_commit_order` dense `1..k`; `sequence` tetap total commit order lintas transactions.
5. `commit_group_nonce` adalah 32-byte random lowercase hex yang digenerate sekali per transaction attempt dan disimpan agar digest recomputeable. Nonce bukan idempotency key dan tidak boleh dipakai ulang lintas transaction attempts. Retry setelah rollback/uncertain outcome tetap wajib melalui domain idempotency check sebelum write baru; bila write baru memang dilakukan, nonce baru wajib.
6. `commit_group_digest` exact formula ada di section 5.3. Ia adalah commitment/grouping proof, bukan proof business correctness; proof business ada pada rows/digests/oracle.
7. `mutation_instance_digest` unique per ledger row dan exact formula ada di section 5.3. Ia mencegah replay baris ledger identik.
8. `movement_ordinal` wajib non-null untuk mutation yang menghasilkan logical movement baru; untuk rows lain null. Collision/gap/reuse adalah corruption.
9. Grain canonical: **satu physical row report-relevant = satu logical fact identity**. Detail rows dalam aggregate tidak berbagi identity header. Relasi aggregate direpresentasikan lewat `lineage_parent_identity`, `commit_group_digest`, dan domain payload refs. Ini menjaga `UNIQUE(logical_fact_identity)` tetap executable.
10. Audit-visible business mutation menghasilkan domain ledger rows untuk business facts **dan** satu ledger row terpisah `mutation_kind='AUDIT_EVENT'` untuk setiap post-genesis audit event. Ledger audit row itulah yang direferensikan `federation_audit_chain`; chain tidak boleh menunjuk domain ledger row. Audit lineage dibagi exact: **migration-copied `audit_events` rows tetap mempunyai `federation_lineage` rows seperti physical copied facts lain** agar logical lineage companion one-to-one completeness tidak rusak; **post-genesis runtime `audit_events` tidak mempunyai runtime rows di `federation_lineage`** karena `federation_audit_chain` adalah specialized lineage/provenance canonical mereka. Genesis audit event juga tidak mempunyai generic lineage row; chain row pertama plus ledger sequence 1 adalah provenance migration attestation. Oracle memperlakukan aturan hybrid ini sebagai contract explicit, bukan coverage gap.
11. `schema_version` adalah lane-local SQLite schema integer canonical decimal string pada saat write (misalnya `"905"` sebagai format, bukan nomor target yang dipilih dokumen ini). Ia bukan schema descriptor hash; descriptor/input digest binding berada pada artifact/report. Runtime boot guard menolak write bila current schema tidak sama dengan activated schema contract.
12. `committed_at_utc_micros` diagnostic saja. Ordering authoritative adalah `sequence`; clock host dapat non-monotonic dalam batas audit clock policy existing.
13. Ledger append-only. Tidak ada update/delete. Correction adalah row baru.

Mutation kind semantics exact:

| Kind | Pemakaian wajib |
|---|---|
| `FEDERATION_GENESIS` | hanya `sequence=1` migration genesis; dilarang runtime |
| `DOMAIN_FACT` | insert immutable economic/operational fact baru (movement, sale/payment/allocation, journal fact, opname observation, evidence fact) |
| `DOMAIN_LIFECYCLE` | state transition pada operational entity mutable yang logical identity-nya stabil (misalnya open→close/activate→post sesuai domain registry) |
| `REFERENCE_SNAPSHOT` | create/update reference/master-data row yang termasuk reference snapshot universe dan dapat mengubah dimensional reporting interpretation |
| `AUDIT_EVENT` | ledger counterpart operational audit event; genesis exception dijelaskan pada audit invariant |

Write-path registry menentukan kind per builder. Implementation tidak boleh memilih kind ad hoc di call site.

### 4.2 `federation_lineage`

```sql
CREATE TABLE federation_lineage(
  physical_table TEXT NOT NULL,
  physical_key_sha256 TEXT NOT NULL CHECK(length(physical_key_sha256)=64),
  logical_fact_identity TEXT NOT NULL,
  original_source_identity_json TEXT NULL,
  physical_copy_identity_json TEXT NOT NULL,
  install_mode TEXT NOT NULL CHECK(install_mode IN('MIGRATION_COPY','RUNTIME')),
  partition_class TEXT NOT NULL CHECK(partition_class IN(
    'EXACT_ACTIVITY_COPY','BASELINE_EFFECT','REFERENCE_COPY','EXACT_NEW','REJECT_QUARANTINED'
  )),
  reason_codes_json TEXT NOT NULL,
  lineage_parent_identity TEXT NULL,
  copy_lineage_digest TEXT NULL,
  row_partition_manifest_sha256 TEXT NULL CHECK(row_partition_manifest_sha256 IS NULL OR length(row_partition_manifest_sha256)=64),
  logical_lineage_companion_sha256 TEXT NULL CHECK(logical_lineage_companion_sha256 IS NULL OR length(logical_lineage_companion_sha256)=64),
  migration_input_sha256 TEXT NOT NULL CHECK(length(migration_input_sha256)=64),
  created_mutation_sequence INTEGER NOT NULL REFERENCES federation_mutation_ledger(sequence),
  row_digest TEXT NOT NULL CHECK(length(row_digest)=64),
  PRIMARY KEY(physical_table,physical_key_sha256),
  UNIQUE(logical_fact_identity),
  CHECK((install_mode='MIGRATION_COPY' AND created_mutation_sequence=1 AND partition_class<>'EXACT_NEW'
         AND original_source_identity_json IS NOT NULL AND copy_lineage_digest IS NOT NULL
         AND row_partition_manifest_sha256 IS NOT NULL AND logical_lineage_companion_sha256 IS NOT NULL
         AND migration_input_sha256 IS NOT NULL)
        OR
        (install_mode='RUNTIME' AND created_mutation_sequence>1 AND partition_class='EXACT_NEW'
         AND original_source_identity_json IS NULL AND copy_lineage_digest IS NULL
         AND row_partition_manifest_sha256 IS NULL AND logical_lineage_companion_sha256 IS NULL))
) STRICT;
CREATE INDEX federation_lineage_partition_idx
  ON federation_lineage(partition_class,physical_table,physical_key_sha256);
CREATE INDEX federation_lineage_parent_idx
  ON federation_lineage(lineage_parent_identity) WHERE lineage_parent_identity IS NOT NULL;
```

Invariant lineage:

- `ARCHIVE_ONLY_DETAIL` tidak valid pada exact DB table ini.
- `REJECT_QUARANTINED` hanya boleh hadir bila upstream companion memang memuat physically copied quarantine evidence. Production seal tetap mengikuti cross-design rule unresolved critical quarantine nol; presence rehearsal/quarantine bukan production pass.
- Satu logical identity hanya boleh satu physical row. Satu physical row hanya satu logical identity.
- `physical_copy_identity_json` adalah canonical source identity untuk row yang benar-benar ada di exact target. Untuk migration rows ia adalah copy target identity yang diverifikasi companion; untuk runtime `EXACT_NEW` ia adalah canonical identity physical row exact itu sendiri. Field ini tidak boleh null atau arbitrary duplicate prose.
- `migration_input_sha256` pada runtime dan migration rows sama dengan genesis migration input digest untuk incarnation exact ini. Drift berarti wrong incarnation/artifact binding.
- `created_mutation_sequence` tidak berarti waktu ekonomi; ia adalah install/first-write proof. Runtime mutation ledger rows berikutnya dapat mereferensikan logical identity yang sama untuk lifecycle updates.
- Migration-time rows tidak boleh dimutasi menjadi runtime rows. Runtime rows tidak boleh dibackfill sebagai migration rows.

### 4.3 `federation_audit_chain`

```sql
CREATE TABLE federation_audit_chain(
  chain_sequence INTEGER PRIMARY KEY CHECK(chain_sequence>0),
  audit_event_id INTEGER NOT NULL UNIQUE REFERENCES audit_events(id),
  mutation_sequence INTEGER NOT NULL UNIQUE REFERENCES federation_mutation_ledger(sequence),
  event_id TEXT NOT NULL UNIQUE,
  occurred_at_utc_micros INTEGER NOT NULL,
  actor_id TEXT NULL,
  device_id TEXT NULL,
  session_id TEXT NULL,
  location_id TEXT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_key_sha256 TEXT NOT NULL CHECK(length(entity_key_sha256)=64),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64),
  predecessor_digest TEXT NOT NULL CHECK(length(predecessor_digest)=64),
  chain_digest TEXT NOT NULL CHECK(length(chain_digest)=64),
  chain_mode TEXT NOT NULL CHECK(chain_mode='EXACT_POST_GENESIS'),
  boundary_lineage_json TEXT NOT NULL,
  redaction_class TEXT NOT NULL,
  attachment_refs_json TEXT NOT NULL,
  row_digest TEXT NOT NULL CHECK(length(row_digest)=64)
) STRICT;
CREATE INDEX federation_audit_chain_time_idx
  ON federation_audit_chain(occurred_at_utc_micros,chain_sequence);
CREATE INDEX federation_audit_chain_action_idx
  ON federation_audit_chain(action,chain_sequence);
CREATE INDEX federation_audit_chain_entity_idx
  ON federation_audit_chain(entity_type,entity_key_sha256,chain_sequence);
```

Invariant audit chain:

1. `chain_sequence` dialokasikan di dalam write transaction yang sama sebagai `COALESCE(MAX(chain_sequence),0)+1`; committed values dense `1..MAX(chain_sequence)` untuk exact segment. Gap committed adalah corruption.
2. Row pertama exact segment memakai terminal archive chain digest sebagai `predecessor_digest`. Fixture tanpa archive boleh memakai 64 zero hex hanya bila environment `fixture` dan boundary fixture menyatakannya eksplisit.
3. Audit universe dipartisi exact memakai audit highwater/key handoff boundary. Misal boundary audit highwater adalah `A_N` dan genesis audit event id adalah `G`:
   - setiap copied pre-genesis `audit_events` row mempunyai `id<=A_N` dan tidak mempunyai exact chain row; ia dicakup terminal archive chain attestation/complement dan, bila physically copied, mempunyai migration row di `federation_lineage` dari companion;
   - migration tidak boleh menulis operational audit event selain genesis. Karena itu tidak boleh ada `audit_events.id` selain `G` pada interval `(A_N,G]`. Bila ada, audit event itu unclassified migration write dan verification fail-closed;
   - genesis event `G` exactly-one chain row `chain_sequence=1` dan boleh menunjuk ledger `sequence=1` `mutation_kind='FEDERATION_GENESIS'` karena audit event itu sendiri adalah genesis attestation;
   - setiap operational post-genesis `audit_events` row (`id>G`) wajib exactly-one chain row, exactly-one audit event, dan exactly-one ledger row `mutation_kind='AUDIT_EVENT'`; setiap chain row selain genesis wajib memenuhi linkage yang sama.
   Boundary highwater/membership dan `sqlite_sequence` evidence harus berasal dari key/highwater handoff. Bila evidence tidak membuktikan monotonic/no-reuse audit id, migration input invalid.
4. `event_id` deterministic exact mengikuti bridge R3: `"auditv2:" + SHA256(canonicalReportJson({auditEventId,boundaryManifestSha256,exactGenesisDigest}))`. Tidak ada field tambahan seperti chain segment di formula ini; boundary/genesis digest sudah mengikat incarnation exact.
5. `occurred_at_utc_micros` diagnostic; ordering authoritative adalah `chain_sequence`.
6. Chain verification dilakukan sebelum export/emission. Tidak ada partial valid audit export.
7. Redaction adalah emission concern. `redaction_class` menjelaskan kebijakan redaksi, tetapi underlying canonical event digest tidak ditulis ulang.

#### 4.3.1 Exact derivation dari kolom `audit_events` existing

Chain rows hanya ditulis untuk genesis dan runtime post-genesis events, sehingga mapping ini berlaku pada rows yang composer kendalikan penuh; copied pre-genesis rows tidak pernah masuk chain. Mapping exact v1:

| chain field | derivation exact dari stored row |
|---|---|
| `audit_event_id` | stored integer `id`, apa adanya |
| `occurred_at_utc_micros` | `occurred_at` wajib canonical UTC ISO-8601 bentuk `YYYY-MM-DDTHH:MM:SS.sssZ` (persis output `Date.prototype.toISOString`, millisecond precision); parse ke epoch milliseconds lalu `*1000`. Format lain/unparseable → composer fail-closed sebelum insert |
| `actor_id` | `actor_user_id` byte-exact (null preserved) |
| `device_id` | `actor_device_id` byte-exact (null preserved) |
| `session_id` | `actor_session_id` byte-exact (null preserved) |
| `location_id` | integer `location_id` dikonversi canonical decimal string tanpa padding/locale; null preserved |
| `action` | stored `action` byte-exact |
| `entity_type` | `object_type` bila non-null; bila null memakai sentinel reserved `audit.entity.none`. String sentinel ini reserved: canonical writer menolak event baru yang `object_type`-nya byte-equal sentinel, sehingga tidak ada ambiguity display |
| `entity_key_sha256` | `SHA256("exact-federation-audit-entity-v1" \|\| canonicalReportJson({objectType,objectId}))` dengan null preserved sebagai JSON null — null-vs-string distinction tidak hilang meski display memakai sentinel |
| `redaction_class` | lookup exact `action→redactionClass` dari registry artifact `exact-federation-writepath-registry.v1` yang versioned dan ter-digest; action tidak terdaftar atau class kosong → write ditolak. Kebenaran semantik tiap class tetap downstream consumer/cost-redaction gate; contract hanya menjamin determinisme dan membership |
| `attachment_refs_json` | canonical JSON `'[]'` untuk seluruh v1 — schema existing tidak mempunyai attachment; attachment masa depan memerlukan registry amendment versioned |
| `boundary_lineage_json` | runtime rows: canonical object mengikat `boundaryManifestSha256` + `exactGenesisDigest` + `migrationInputSha256`; genesis row mengikat boundary/baseline/partition/ordinal/input digests sesuai §genesis payload |

`is_remote` dan kolom physical lain di luar canonical projection R3 tetap tersimpan di `audit_events` tetapi tidak masuk chain event digest — chain berkomitmen pada canonical projection bridge R3, bukan setiap kolom physical. Ledger `AUDIT_EVENT` payload digest memakai formula audit payload yang sama (§5) sehingga tidak ada dua digest berbeda untuk event yang sama.

### 4.4 `federation_ordinal_allocator`

```sql
CREATE TABLE federation_ordinal_allocator(
  family TEXT PRIMARY KEY,
  highwater INTEGER NOT NULL CHECK(highwater>=0),
  boundary_manifest_sha256 TEXT NOT NULL CHECK(length(boundary_manifest_sha256)=64),
  movement_ordinal_manifest_sha256 TEXT NOT NULL CHECK(length(movement_ordinal_manifest_sha256)=64),
  source_snapshot_digest TEXT NOT NULL CHECK(length(source_snapshot_digest)=64),
  migration_input_sha256 TEXT NOT NULL CHECK(length(migration_input_sha256)=64),
  installed_mutation_sequence INTEGER NOT NULL REFERENCES federation_mutation_ledger(sequence),
  algorithm_version TEXT NOT NULL,
  environment TEXT NOT NULL CHECK(environment IN('fixture','rehearsal','production')),
  CHECK(family='inventory_movement')
) STRICT;
```

Family pertama hanya `inventory_movement` karena itu satu-satunya ordinal family dalam contract upstream saat ini. Family baru memerlukan amendment versioned.

Trigger/database backstop logical:

- `UPDATE` valid hanya `highwater_new=highwater_old+1` dan seluruh binding fields (`family`, artifact digests, algorithm version, environment, installed mutation sequence) byte-identical.
- `DELETE` dilarang.
- `INSERT` kedua untuk family sama ditolak primary key.
- Trigger tidak membuktikan business write coverage; ia hanya mencegah downgrade/reuse/manual highwater mutation. Coverage tetap dibuktikan write-path oracle.

### 4.5 Migration control plane sementara

```sql
CREATE TABLE _federation_migration_state(
  migration_id TEXT PRIMARY KEY,
  migration_input_sha256 TEXT NOT NULL,
  authorization_sha256 TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN('SCHEMA_READY','GENESIS_INSTALLED','INSTALLING','VERIFYING','SEALED','FAILED')),
  environment TEXT NOT NULL CHECK(environment IN('fixture','rehearsal','production')),
  batch_size_rows INTEGER NOT NULL CHECK(batch_size_rows>0),
  batch_size_bytes INTEGER NOT NULL CHECK(batch_size_bytes>0),
  next_batch_index INTEGER NOT NULL CHECK(next_batch_index>=0),
  journal_head_digest TEXT NOT NULL,
  failure_json TEXT NULL,
  created_at_utc_micros INTEGER NOT NULL,
  updated_at_utc_micros INTEGER NOT NULL
) STRICT;
CREATE TABLE _federation_migration_batch(
  migration_id TEXT NOT NULL REFERENCES _federation_migration_state(migration_id),
  batch_index INTEGER NOT NULL CHECK(batch_index>=0),
  first_position_sha256 TEXT NOT NULL CHECK(length(first_position_sha256)=64),
  last_position_sha256 TEXT NOT NULL CHECK(length(last_position_sha256)=64),
  row_count INTEGER NOT NULL CHECK(row_count>=0),
  rows_sha256 TEXT NOT NULL CHECK(length(rows_sha256)=64),
  committed_at_utc_micros INTEGER NOT NULL,
  batch_digest TEXT NOT NULL CHECK(length(batch_digest)=64),
  PRIMARY KEY(migration_id,batch_index)
) STRICT;
```

Control plane ini mutable selama migration dan **bukan trust anchor**. Trust anchor adalah exported migration evidence/report final yang hash-bound ke input/authorization/artifact refs. Setelah seal verification, control export wajib diverifikasi, lalu control objects dibersihkan dalam controlled cleanup step. Bila crash terjadi sebelum cleanup, recovery wajib memakai state/journal aktual; tidak ada auto-delete target.

Bootstrap exact:

- `migration_id` deterministic: `"xlmig1:" + migration_input_sha256`. Input yang sama rerun ke migration id sama; input berbeda wajib id berbeda. Ini membuat idempotency/conflict machine-checkable.
- Control row tidak dapat ada sebelum control schema ada. `VALIDATED` adalah pre-control journal phase dalam artifact journal dan karena itu sengaja tidak ada pada enum DB; row DB pertama dibuat pada `SCHEMA_READY` dengan `journal_head_digest` initial yang sudah commit pada validation evidence. Implementation tidak boleh mengaku state DB `VALIDATED` existed sebelum schema.
- Initial journal head: `SHA256("exact-federation-migration-journal-init-v1"||migration_input_sha256)` dengan input digest lowercase hex ASCII exact.
- Position digest: `SHA256("exact-federation-lineage-position-v1"||canonicalReportJson({physicalTable,physicalKeySha256}))`.
- `rows_sha256`: `SHA256("exact-federation-lineage-batch-rows-v1"||canonicalReportJson(entries))`, dengan `entries` array ascending position order berisi object exact `{positionSha256,rowDigest}` untuk setiap lineage row batch; bukan concatenation ad hoc dan bukan hanya count.
- `batch_digest`: `SHA256("exact-federation-migration-batch-v1"||canonicalReportJson({migrationId,batchIndex,firstPositionSha256,lastPositionSha256,rowCount,rowsSha256,previousBatchDigest}))`. Untuk `batchIndex=0`, `previousBatchDigest` adalah initial journal head exact; untuk `batchIndex>0`, ia adalah `batch_digest(batchIndex-1)`. `committed_at_utc_micros` diagnostic dan tidak masuk digest agar retry/crash comparison deterministic.
- `journal_head_digest` sesudah batch `i` adalah `batch_digest(i)`; verifier memeriksa chain contiguous dari initial head.
- Setiap batch transaction wajib dalam transaction yang sama: insert batch row, insert lineage rows batch, dan update `_federation_migration_state` ke `next_batch_index=i+1` plus `journal_head_digest=batch_digest(i)`. Bila salah satu absent/mismatch saat recovery, state dianggap partial/corrupt sesuai matrix; tidak ada heuristic repair.

### 4.6 Append-only enforcement minimum

`federation_mutation_ledger`, `federation_lineage`, dan `federation_audit_chain` wajib memakai unconditional aborting `BEFORE UPDATE` dan `BEFORE DELETE` triggers. Error harus menyebut immutable federation evidence. Trigger tidak boleh conditional/toggleable, dan schema descriptor final harus membuktikan trigger presence/shape. `federation_ordinal_allocator` adalah satu-satunya mutable federation metadata dan dibatasi seperti section 4.4.

## 5. Canonical identity, hash, dan wire representation

### 5.1 Canonicalization authority

Ada dua canonicalization domain yang tidak boleh dicampur:

1. **Boundary/copy-forward verification domain.** Upstream artifact envelope/content bytes, key/highwater manifests, source row digests, dan physical key/row encoding diverifikasi memakai `kasir-sendiri-canonical-json-sha256-v1` plus CFRVE-1/typed binary profile boundary (`u32be`, TEXT/BLOB byte-preserving, tanpa Unicode normalization). Installer tidak boleh merecompute upstream digest dengan federated canonical JSON lalu menyamakannya dengan digest upstream.
2. **Exact/federation semantic domain.** Logical fact identity, exact genesis digest, mutation/lineage/audit semantic digests, exact-side report/proof/oracle artifact payloads, dan setiap kemunculan `canonicalReportJson(...)` dalam dokumen ini memakai `report-federation-canonical-json-sha256-v1` dari federated bridge R3 tanpa fork: UTF-8, no trailing newline, object keys sorted UTF-16 code-unit, arrays order-sensitive kecuali schema menyatakan sorted-set, integers/bigints decimal strings canonical, Unicode NFC, `undefined`/nonfinite/float dilarang. Golden vector RFCJ-* pada bridge wajib tetap pass.

Domain-separated digest tidak boleh reuse lintas label atau lintas canonicalization domain. Bila sebuah digest upstream tidak menyatakan algorithm/canonicalization domain exact, input artifact invalid/incomplete dan migration fail-closed.

Konsekuensi companion: karena bridge R3 mendefinisikan `logicalFactIdentity` dan `copyLineageDigest` memakai canonical report JSON, companion wajib menyatakan/memakai algorithm itu untuk field logical lineage tersebut walau envelope JSONL companion sendiri memakai boundary canonicalization. Bila companion schema final tidak menyatakan hal ini atau memakai algorithm lain, lane implementation STOP untuk amendment lintas workstream; installer tidak boleh silent translate.

Exact-side artifact payload bytes memakai report-federation canonicalization. Signature/trust cryptography, key epoch, witness, custody, dan verification chain mengikuti `archive-cutoff-trust-bundle.v1`; envelope exact-side adalah artifact schema exact-side versioned, bukan reuse byte schema copy-forward. Bila trust implementation existing ternyata mengharuskan boundary canonical envelope bytes, itu adalah cross-artifact amendment gate, bukan improvisasi installer.

CFRVE-1/typed key encoding memakai profile boundary canonicalization suite `u32be` yang sama dengan copy-forward/boundary untuk physical keys/rows. Tidak ada encoding key kedua untuk exact lineage.

### 5.2 Identity formula exact

`canonical-source-identity.v1`:

```json
{
  "table":"<table>",
  "keyEncoding":"CFRVE-1",
  "keyParts":["<typed-key-part-hex-or-scalar>"],
  "collation":"BINARY",
  "keySha256":"<64hex>"
}
```

`physical_key_sha256 == keySha256`.

`logicalFactIdentity`:

```text
"lfiv1:" + SHA256(
  canonicalReportJson({
    identityVersion:"logical-fact-identity.v1",
    originSystem:"legacy-archive"|"exact",
    table,
    keyParts,
    keyEncoding:"CFRVE-1",
    snapshotOrGenesisDigest
  })
)
```

Untuk copied legacy rows, `originSystem='legacy-archive'` dan `snapshotOrGenesisDigest` adalah frozen snapshot digest yang dibawa companion. Untuk runtime `EXACT_NEW`, `originSystem='exact'` dan digest adalah `exactGenesisDigest`. Runtime implementer tidak mengubah formula ini; bila companion upstream memakai versi identity lain, migration fail-closed daripada silent translate.

`exactGenesisDigest` mengikuti bridge R3 dengan amendment anti-circular section 3:

```text
SHA256(
  "report-exact-genesis-v1" ||
  canonicalReportJson({
    boundaryManifestSha256,
    rowPartitionManifestSha256,
    baselineArtifactSha256,
    movementOrdinalManifestSha256,
    exactSchemaVersion,
    migrationArtifactSha256
  })
)
```

`migrationArtifactSha256` adalah digest `exact-federation-migration-input.v1`, bukan final report.

### 5.3 Row/mutation/lineage digest

Dalam semua formula berikut, label domain adalah ASCII bytes exact dan `canonicalReportJson(...)` adalah UTF-8 canonical bytes; `||` berarti concatenation byte tanpa separator tambahan.

- `copyLineageDigest`: SHA256 domain-separated atas canonical report JSON seluruh lineage fields selain digest itu sendiri. Migration-time value authoritative berasal companion; installer hanya verify/recompute, tidak invent.
- `row_digest` pada ledger/lineage/audit chain: SHA256 domain-separated atas canonical report JSON object yang berisi seluruh semantic columns row dengan nama column snake_case exact, `null` explicit, dan tanpa `row_digest` itu sendiri. Labels masing-masing: `"exact-federation-ledger-row-v1"`, `"exact-federation-lineage-row-v1"`, `"exact-federation-audit-chain-row-v1"`.
- `payload_digest` ledger:

```text
SHA256(
  "exact-federation-mutation-payload-v1" ||
  canonicalReportJson({
    schemaVersion:"exact-federation-mutation-payload.v1",
    writePathId,
    operation,
    table,
    primaryKey,                 -- canonical-source-identity.v1 object
    beforeRowDigests,           -- array sorted by table/keySha256; empty for insert
    afterRowDigests,            -- array sorted by table/keySha256; empty for delete
    domainPayloadRedactedDigest,-- 64hex or explicit null
    economicAtUtcMicros,        -- decimal string or null on wire; integer internal
    postedAtUtcMicros,          -- decimal string or null on wire; integer internal
    movementOrdinal             -- decimal string or null on wire; integer internal
  })
)
```

  Setiap entry before/after row digest adalah `{table,keySha256,rowDigest}`. Row digest domain memakai CFRVE-1/typed canonical row encoding boundary suite. Payload tidak menyimpan secret, credential, private path, attachment bytes, atau cost data mentah kepada actor yang tidak berhak; ia menyimpan digests/redacted canonical refs yang cukup untuk verification.
- `commit_group_digest`:

```text
SHA256(
  "exact-federation-commit-group-v1" ||
  canonicalReportJson({
    schemaVersion:"exact-federation-commit-group.v1",
    nonce:commit_group_nonce,
    writePathId,
    actorId,deviceId,sessionId,locationId,
    payloadDigestsInIntraCommitOrder
  })
)
```

  `payloadDigestsInIntraCommitOrder` memuat payload digest setiap ledger row dalam urutan `intra_commit_order`, termasuk audit ledger rows. Karena payload digest tidak bergantung pada group digest, tidak ada circularity.
- `mutation_instance_digest`:

```text
SHA256(
  "exact-federation-mutation-instance-v1" ||
  canonicalReportJson({
    schemaVersion:"exact-federation-mutation-instance.v1",
    commitGroupDigest,commitGroupNonce,intraCommitOrder,
    mutationClass,mutationKind,tableName,primaryKeySha256,
    logicalFactIdentity,lineageParentIdentity,
    economicAtUtcMicros,postedAtUtcMicros,movementOrdinal,
    payloadDigest,actorId,deviceId,sessionId,locationId,
    writePathId,schemaVersion,environment
  })
)
```

  `sequence`, `committed_at_utc_micros`, `row_digest`, dan digest itu sendiri excluded. Null fields explicit dalam canonical object.
- Audit `payload_sha256`: SHA256 `"exact-federation-audit-payload-v1" || canonicalReportJson({beforeJsonText,afterJsonText,outcome,reason,approvalId,correlationId,isRemote,networkContextJson})` dengan derivation exact: `beforeJsonText`/`afterJsonText`/`networkContextJson` adalah stored TEXT `before_json`/`after_json`/`network_context_json` byte-exact sebagai string (null → JSON null, tidak diparse ulang); `outcome`,`reason`,`approvalId`←`approval_id`,`correlationId`←`correlation_id` byte-exact/null; `isRemote` null preserved, selainnya boolean dari integer `is_remote` (`0`→false,`1`→true; nilai lain mustahil oleh CHECK). Digest ini menggantikan reliance pada legacy `payload_hash` yang nullable dan tidak mencakup seluruh semantic event.
- Audit event/chain digest memakai formula bridge R3: `eventDigest=SHA256("report-audit-event-v1"||canonicalEventBytes)` dan `chainDigest(n)=SHA256("report-audit-chain-v1"||chainDigest(n-1)||eventDigest(n))`. Untuk exact segment, `chainDigest(0)` adalah terminal archive chain digest yang menjadi `predecessor_digest` row pertama; fixture tanpa archive memakai 64 zero hex hanya dalam fixture explicit. Tidak ada algorithm audit kedua.

Genesis ledger row exact minimum:

- `table_name='_federation'`;
- keyParts tunggal `["federation-genesis"]` memakai CFRVE-1 text encoding;
- `logical_fact_identity` memakai origin `exact` dan `exactGenesisDigest`;
- `write_path_id='federation.migration.genesis'`;
- `operation='FEDERATION_GENESIS'`;
- `mutation_class='MIGRATION_TIME'`, `mutation_kind='FEDERATION_GENESIS'`, `sequence=1`;
- payload digest commit pada boundary/baseline/partition/ordinal/input/trust/terminal-audit digests;
- audit action genesis exact adalah `migration.federation_genesis` dan harus dinyatakan dalam write-path registry; tidak ada improvisasi string per implementation.

### 5.4 Wire artifact representation

Wire JSON artifacts memakai decimal strings untuk integer 64-bit/microsecond timestamps/ordinals/sequences. SQLite internal memakai INTEGER. Digests lowercase hex tanpa prefix kecuali field artifact id yang memang schema upstream memakai `sha256:<hex>`; dokumen yang membedakan digest dan id tidak boleh mencampurnya.

Artifacts minimum:

1. `exact-federation-migration-input.v1` — immutable technical input bundle.
2. `exact-federation-migration-authorization.v1` — signed owner authorization envelope; isi section 11.
3. `exact-federation-migration-report.v1` — final evidence/report machine-readable.
4. `exact-federation-first-write-proof.v1` — proof first runtime write/ordinal/ledger/lineage/audit linkage.
5. `exact-federation-writepath-registry.v1` — machine coverage registry.
6. `exact-federation-activation.v1` — activation evidence barrier; bukan owner cutover approval.
7. `exact-federation-oracle-report.v1` — output acceptance oracle.

Setiap artifact payload memuat `schemaVersion`, `algorithmVersion`, `environment`, `installationId`, `databaseInstanceId`, `snapshotOrIncarnationRef`, `createdAtUtcMicros`, artifact/input refs+digests, dan `extensions` namespaced additive saja. Payload tidak menyimpan content digest dirinya sendiri. Content digest adalah SHA256 atas payload canonical bytes exact.

Transmisi/publication logical adalah payload bytes plus detached `exact-federation-artifact-envelope.v1`. Envelope memuat minimum `artifactRole`, `artifactSchema`, `artifactVersion`, `artifactContentId`, `payloadBytes`, `payloadSha256`, `canonicalization:"report-federation-canonical-json-sha256-v1"`, producer/implementation refs, installation/database refs, signer key epoch, signature algorithm/domain, signature, witness refs, dan extensions namespaced. Envelope memakai report-federation canonicalization tetapi cryptography/trust chain `archive-cutoff-trust-bundle.v1`. Transport boleh membungkus payload+envelope dalam container operasional, tetapi oracle wajib memverifikasi logical separation ini; digest payload tidak boleh berubah karena wrapper.

Production-shaped signature/trust verification mengikuti `archive-cutoff-trust-bundle.v1`; fixture tetap tagged fixture walau memakai format signature sama.

## 6. Migration executable state machine

### 6.1 Phase separation

Schema migration dan data migration dipisah. DDL tidak boleh digabung dengan mass backfill dalam satu migration unit yang sulit di-resume. Target schema version tidak dipilih dokumen ini; schema authority/owner implementation gate harus menetapkan contiguous lane-local version tanpa collision dengan lanes lain. Migration immutable setelah production use; perbaikan memakai forward migration baru.

State machine wajib:

```text
INIT
 → VALIDATED
 → SCHEMA_READY
 → GENESIS_INSTALLED
 → INSTALLING
 → VERIFYING
 → SEALED
```

`FAILED` adalah observational terminal marker untuk attempt itu. Retry hanya boleh melalui recovery verifier pada state/input digest sama; tidak ada overwrite artifacts atau reuse migration id untuk input berbeda.

### 6.2 Phase semantics

1. **VALIDATED**
   - verify authorization, input artifact set, environment, installation/database instance, schema descriptor, trust bundle, owner decision refs, freeze/writer-stop evidence, write-path registry, key/highwater handoff;
   - target exact DB harus berada pada schema/artifact baseline yang dinyatakan input. Wrong schema/app/artifact hash => STOP;
   - untuk production-shaped execution, writer-stop/fencing proof harus sah sebelum data write pertama.
2. **SCHEMA_READY**
   - apply controlled DDL additive untuk federation tables/index/triggers/control plane;
   - verify object inventory canonical. Trigger unexpected/missing => fail;
   - tidak ada business data mutation pada phase ini selain migration metadata yang schema-owned.
3. **GENESIS_INSTALLED**
   - dalam satu transaction: insert migration genesis audit event, insert ledger `sequence=1` `mutation_kind='FEDERATION_GENESIS'`, insert first exact audit-chain row, dan insert allocator row dengan highwater `N`;
   - genesis payload/audit `boundary_lineage_json` mengikat boundary/baseline/partition/ordinal/input digests dan terminal archive chain predecessor;
   - sampai state ini, exact DB belum runtime-enabled.
4. **INSTALLING**
   - stream logical lineage companion in deterministic ascending order `(physical_table,physical_key_sha256)`; batching bounded rows+bytes. Companion producer wajib emit order itu. Installer memvalidasi ordering saat streaming; wrong order fail-closed. Installer tidak boleh in-memory/global sort companion besar karena itu melanggar memory bound;
   - setiap batch transaction menulis lineage rows dan `_federation_migration_batch` bersama;
   - rows hanya dipasang untuk physical rows yang benar-benar ada di target dan cocok key digest/copy identity;
   - tidak ada per-row mutation ledger writes;
   - unknown/missing/extra/contradictory row membuat batch fail sebelum commit.
5. **VERIFYING**
   - recompute independent counts/digests companion vs installed lineage vs physical target rows;
   - verify no `EXACT_NEW` migration rows, no archive-only lineage, logical identity uniqueness, partition counts per class, highwater allocator `N`, genesis/audit chain, schema inventory, trigger inventory, FK/integrity;
   - write final verification section dalam journal sebelum seal.
6. **SEALED**
   - export control evidence final, compute `exact-federation-migration-report.v1`, fsync/reconcile artifact publication;
   - cleanup control objects hanya setelah export verified;
   - sealed DB masih **belum operational/runtime-enabled** sampai activation evidence/owner gate terpisah terpenuhi.

### 6.3 Runtime activation barrier

Migration seal dan runtime activation adalah dua keputusan/artifact berbeda. Activation barrier minimum:

- migration report final pass;
- first-write rehearsal/proof fixture pass pada copy/disposable target sebelum production activation;
- exact write-path registry digest ter-install/verified pada runtime build yang sama;
- owner/runtime gate XG-22 + runtime ownership/remediation XG-19 explicit sebagaimana berlaku;
- bridge consumer version cocok;
- writer startup memeriksa federation schema/marker/artifact binding sebelum menerima write report-relevant.

Activation evidence `exact-federation-activation.v1` tidak diproduksi dokumen ini sebagai owner approval. Ia hanya format evidence yang nanti harus diverifikasi. Tidak ada production GO inference.

## 7. Ordinal allocator dan first-write no-reuse proof

### 7.1 Allocation algorithm

Untuk setiap new logical inventory movement dalam satu `BEGIN IMMEDIATE` transaction:

1. `UPDATE federation_ordinal_allocator SET highwater=highwater+1 WHERE family='inventory_movement' RETURNING highwater` — nilai returned adalah ordinal candidate.
2. Insert business movement row dan ledger row memakai ordinal itu dalam transaction sama.
3. Insert/update lineage runtime rows sesuai logical fact contract.
4. Insert audit/chain rows bila mutation audit-visible.
5. Commit. Bila salah satu gagal, seluruh transaction rollback; allocator highwater tidak maju pada committed state.

Karena SQLite serializes write transactions pada database ini dan allocator update berada dalam write transaction yang sama, dua runtime writers tidak dapat memperoleh ordinal sama. Test concurrency harus membuktikan winner/loser exact; retry idempoten tidak menghasilkan double movement.

### 7.2 First-write proof exact

`exact-federation-first-write-proof.v1` wajib memuat:

- boundary/ordinal manifest/input/migration report digests;
- `N` highwater input;
- first runtime movement key/logical identity/mutation sequence/movement ordinal;
- proof `firstOrdinal=N+1`;
- commit group/ledger/lineage/audit chain linkage;
- negative test ids untuk reuse `N`, duplicate `N+1`, gap `N+2`, highwater downgrade, missing allocator row, wrong manifest digest, rollback/no committed row;
- concurrency proof dua competing writers exactly satu winner atau keduanya serialized dengan ordinals contiguous sesuai business commits;
- environment tag.

Proof bukan optional narrative. Bridge inventory/kartu stok/opname fail-closed tanpa artifact proof valid.

### 7.3 Key/logical-identity no-reuse

`logicalFactIdentity` memakai physical key + genesis digest. Karena itu physical primary key report-relevant tidak pernah boleh reuse. Key/highwater handoff WS-03d adalah input hard gate. Coverage oracle wajib membuktikan untuk setiap report-relevant table:

- integer rowid/highwater tables: allocator/highwater continuity tidak reset; deletion yang dapat menyebabkan reuse dilarang atau table dinyatakan non-report/evidence-only dengan justification;
- TEXT/UUID key tables: collision/reinsertion dengan key sama tetapi semantic berbeda fail-closed;
- immutable fact tables: update/delete triggers existing tidak dilemahkan;
- mutable reference/lifecycle tables: same logical identity boleh berubah state melalui ledger lifecycle rows, tetapi physical key tidak boleh berpindah meaning;
- operational ephemeral tables boleh excluded hanya bila tidak report-relevant dan exclusion itu ada dalam write-path registry.

## 8. Write-path coverage contract

### 8.1 Coverage registry machine-checkable

`exact-federation-writepath-registry.v1` adalah satu authority machine-readable. Entry minimum per write path:

```json
{
  "schemaVersion":"exact-federation-writepath-entry.v1",
  "writePathId":"sales.checkout.commit",
  "sourceSurface":"src/payments.ts::<function-or-route>",
  "transactionOwner":"service|audit|migration|forbidden-raw-sql",
  "writeTables":["sale_documents","payment_allocations","movements","cash_sessions","audit_events"],
  "logicalFactBuilders":["sale_document","payment_allocation","inventory_movement","cash_session_lifecycle"],
  "physicalFactMappings":[
    {"table":"sale_documents","factBuilder":"sale_document","keyColumns":["ref_id"]},
    {"table":"payment_allocations","factBuilder":"payment_allocation","keyColumns":["id"]},
    {"table":"movements","factBuilder":"inventory_movement","keyColumns":["id"]},
    {"table":"cash_sessions","factBuilder":"cash_session_lifecycle","keyColumns":["id"]}
  ],
  "requiresMovementOrdinal":true,
  "requiresReferenceSnapshot":true,
  "auditActions":["sale.create"],
  "permissionRefs":["sale.create"],
  "idempotencyRefs":["posting_requests","sale_documents.idempotency_key"],
  "mutationKinds":["DOMAIN_FACT","DOMAIN_LIFECYCLE","AUDIT_EVENT"],
  "testIds":["XL-WP-001"],
  "coverageClass":"ECONOMIC_FACT|REFERENCE_STATE|AUDIT_ONLY|OPERATIONAL_EVIDENCE|EXCLUDED_JUSTIFIED"
}
```

Registry digest masuk migration input, runtime boot check, migration report, dan oracle report. Unknown write path/table/function atau registry drift => startup/test fail-closed.

### 8.2 Coverage universe minimum

Registry awal wajib mengklasifikasikan seluruh write paths report-relevant HEAD, termasuk minimal:

1. sales checkout, payment tender/allocation, cash session open/close/adjustment;
2. movements sale/purchase/transfer/adjust/bundle_out/reversal, inventory adjustments/reversals, transfer posting;
3. sales returns, return lines, refunds, refund allocations, repayment claims/reversals;
4. receivable documents, payments, tenders, allocations, reversals/cancellations, opening balances;
5. accounting journal entries/lines/reversals/corrections, opening balance batches/lines, drawer variance decisions, channel custody/settlement evidence;
6. stock opname session/line/observation/interim/posting lifecycle;
7. reference/master data yang memengaruhi report snapshots: items/locations/banks/payment channels/customers/customer contact/credit policy/tier/manual hold/account/posting rules;
8. approvals/security/session/device/user/role/permission events yang audit-visible;
9. attachment metadata/upload/link/review/tombstone/quarantine evidence export;
10. fraud policy activation/versions/reviews/scan runs/findings/evidence/checkpoints bila audit/report evidence;
11. backup/restore/migration operational events yang menulis audit events atau evidence report-relevant;
12. audit self-events `audit.read`/`audit.export` dan security clock events sebagai `AUDIT_ONLY`.

Tabel/write yang diklaim non-report hanya sah dengan `EXCLUDED_JUSTIFIED` explicit yang menyatakan mengapa tidak memengaruhi federated reports/provenance/audit. Unknown/new table default report-relevant sampai owner/registry amendment menyatakan sebaliknya.

Runtime lineage semantics exact:

1. Sebelum business write, composer melakukan indexed lookup `federation_lineage` by `(physical_table,physical_key_sha256)` untuk setiap existing mutable/reference row yang akan dimutasi. Bila lineage ada, ledger row wajib memakai `logical_fact_identity` yang tersimpan itu, termasuk bila identity berasal dari copied legacy row. Dengan demikian runtime lifecycle ledger dapat mereferensikan migration-time logical identity tanpa mengubah lineage asal.
2. Untuk insert logical fact baru, composer wajib membuktikan tidak ada existing lineage/physical key conflict, menghitung runtime identity dengan `originSystem='exact'` + `exactGenesisDigest`, lalu insert ledger lebih dahulu dan lineage `EXACT_NEW` sesudahnya dalam transaction yang sama untuk memenuhi FK. Commit/rollback selalu total.
3. Update lifecycle/reference tidak membuat lineage row baru dan tidak mengupdate `created_mutation_sequence`, `install_mode`, atau `original_source_identity_json`. Ledger lifecycle rows yang ordered adalah history mutation; lineage tetap current physical-row mapping pertama.
4. Delete physical report-relevant fact dilarang sebagai runtime semantics. Correction memakai reversal/correction/new lifecycle state sesuai domain. Bila domain existing tampak memerlukan hard delete pada table report-relevant, implementation STOP untuk amendment; tidak boleh silently delete lineage atau membiarkan dangling physical mapping.
5. Insert dengan physical key yang sudah memiliki lineage tetapi physical row missing/contradictory adalah corruption/ambiguous reuse dan fail-closed. Insert dengan physical key baru tetapi lineage logical identity collision juga fail-closed.
6. Post-genesis `audit_events` mengikuti specialized chain rules dan tidak membuat runtime rows di `federation_lineage`; migration-copied audit rows yang sudah mempunyai lineage tidak diubah. Aturan ini tidak melemahkan exactly-one audit/ledger/chain linkage untuk runtime events.

### 8.3 Enforcement layers

1. **Application canonical path.** Semua report-relevant write paths wajib memakai satu federation mutation composer/helper yang membangun transaction, ledger, lineage, ordinal allocation, audit chain, reference snapshot binding, payload digest, dan idempotency proof bersama. Direct raw SQL bypass dilarang untuk runtime.
2. **Database backstop.** Append-only triggers, allocator monotonicity, FK/check/unique constraints. Database trigger tidak cukup untuk membuktikan semantic coverage; ia hanya mencegah tampering kasar.
3. **Static coverage oracle.** Scanner implementation membandingkan registry dengan source inventory SQL writes dan schema write-capable tables. Setiap `INSERT/UPDATE/DELETE` runtime baru tanpa registry entry gagal. Report-relevant runtime write SQL harus statically discoverable. Dynamic table-name interpolation/raw SQL builder yang tidak dapat dibuktikan scanner dilarang kecuali registry memuat expansion proof exhaustive yang tetap machine-checkable.
4. **Dynamic coverage oracle.** Instrumented tests menjalankan write paths dan membuktikan exactly-one logical linkage per expected physical fact row, no extra/missing ledger rows, no audit event tanpa chain, no chain tanpa audit event, dan rollback total.
5. **Runtime boot guard.** Runtime build memverifikasi schema marker, registry digest, migration report status, allocator artifact digest, dan environment sebelum menerima report-relevant writes.

### 8.4 Audit-only dan read self-audit

`audit.read` dan `audit.export` tetap audit events walau tidak mengubah business fact. Mereka wajib ledger rows `mutation_kind='AUDIT_EVENT'` dan chain rows dalam transaction/commit independent sesuai existing audit boundary. Design ini tidak menghapus aturan existing bahwa audit read/export self-audit tidak boleh dirollback caller. Bila business transaction juga menulis audit event, audit event dan business mutation boleh berada dalam commit group sama hanya bila boundary existing mengizinkannya; bila existing action memerlukan independent commit (misalnya wrong-attempt counting/self-audit), ledger/chain mengikuti independent commit itu.

## 9. Lineage companion consumption exact

Input companion diperlakukan sebagai streaming canonical JSONL/artifact sequence sesuai schema upstream; tidak `.all()`/materialize full rows di memory. Consumption oracle melakukan empat pass atau streaming-equivalent yang terbukti bounded:

1. **Manifest pass** — verify schema/version/signature/environment/count/digest/companion-partition equality.
2. **Target membership pass** — untuk setiap companion row, verify physical row target exists dan key digest/CFRVE-1 matches. Streaming join/indexed lookup; tidak memuat seluruh target rows.
3. **Install pass** — insert rows in deterministic batches with row digest recomputation.
4. **Post-install verification pass** — recompute installed count/digest per `(physical_table,partition_class)` and compare companion/manifest exactly.

Fail-closed conditions minimum:

- companion missing/extra/duplicate logical identity;
- original source identity null pada migration row;
- partition class tidak cocok row partition manifest;
- reason code unknown/unversioned;
- copy lineage digest mismatch;
- physical target missing row atau duplicate key hash;
- archive-only row muncul untuk installation;
- `EXACT_NEW` muncul dalam companion/backfill;
- baseline/reference row diperlakukan sebagai activity;
- manifest/companion digest mismatch atau wrong snapshot/boundary/baseline binding.

## 10. Crash, recovery, dan idempotency semantics

### 10.1 Transactional invariants

- Satu batch migration satu SQLite transaction. Crash sebelum commit rollback total; crash setelah commit batch terlihat penuh.
- Journal write/fsync dilakukan setelah commit batch. Crash antara commit dan fsync dapat menyebabkan journal tertinggal; recovery wajib re-verify DB batch rows/digest dan boleh adopt committed state bila exact. Tidak boleh delete/recopy batch hanya karena journal tertinggal.
- Control-plane live rows bukan trust anchor. Final exported report/journal hash-chain adalah evidence.
- Rerun dengan input digest sama bersifat idempotent: state final sealed => verify lalu no-op success; state partial => resume hanya setelah input/environment/schema/journal/artifact binding exact.
- Rerun dengan input digest berbeda pada migration id sama => conflict failure. Input berbeda memerlukan migration id baru dan owner/operator decision baru.
- Tidak ada manual repair, editing artifact, deleting target rows, atau reset highwater sebagai recovery sah.

### 10.2 Crash matrix wajib

Minimum fault injection/process-kill drills:

| ID | Kill/crash point | Expected exact |
|---|---|---|
| XL-C01 | sebelum validation selesai | no DDL/data mutation; restart clean |
| XL-C02 | selama schema DDL transaction | schema rollback or complete transaction; no half object inventory |
| XL-C03 | setelah schema commit sebelum genesis | resume validates schema inventory then genesis |
| XL-C04 | selama genesis transaction | either no genesis rows or complete genesis/ledger/audit/allocator atomically |
| XL-C05 | mid-batch sebelum commit | batch absent; resume repeats same deterministic batch |
| XL-C06 | setelah batch commit sebelum journal fsync | recovery detects committed batch, verifies digest, adopts journal head |
| XL-C07 | selama verification recompute | no state regression; verification reruns bounded |
| XL-C08 | setelah seal DB commit sebelum report fsync/publication | recovery verifies seal and completes publication idempotently |
| XL-C09 | setelah report publication sebelum control cleanup | cleanup only after export verified; rerun safe |
| XL-C10 | power/process kill during first runtime write | business/ledger/lineage/audit/allocator all commit or all absent |
| XL-C11 | corrupted journal line/digest | fail-closed; no heuristic skip |
| XL-C12 | duplicate rerun same input | idempotent verification/no duplicate rows |
| XL-C13 | conflicting input same migration id | machine-readable conflict failure/no mutation |

## 11. Runtime migration authorization dan permission/approval boundaries

### 11.1 Authorization artifact

`exact-federation-migration-authorization.v1` adalah signed envelope machine-readable yang memuat minimum:

- authorization schema/algorithm version;
- owner decision reference XG-22 dan decision digest, chosen scope, witness transcript ref;
- implementation freeze opening reference yang exact dan batas scope;
- migration input digest, implementation commit/package digest, target schema descriptor digest;
- environment `fixture|rehearsal|production`;
- installation id, database instance/incarnation ref, execution window start/end UTC;
- migration actor id, session/device binding requirements, operator/process role;
- predecessor backup/restore-drill/freeze/writer-stop evidence refs;
- artifact root/path policy ref, trust bundle/key epoch/fingerprint refs;
- expiry/not-before/not-after;
- signature/witness envelope.

Authorization tidak boleh berisi private key atau secret. Approval in-app biasa tidak menggantikan owner migration authorization. Authorization migration juga bukan authorization operational cutover dan bukan production GO.

### 11.2 Permission boundary

- Tidak ada endpoint runtime POS/admin biasa untuk menjalankan migration. Migration hanya packaged controlled CLI/service lane yang memverifikasi artifact sebelum write.
- Actor migration harus memenuhi identity/session/device/installation/window evidence sesuai authorization. Design tidak memilih siapa owner; owner decision menentukan.
- Runtime activation adalah permission boundary terpisah. Sebelum activation, application runtime report-relevant writes fail-closed bila federation marker/registry/artifact binding absent atau mismatch.
- `db` file/system access adalah operational custody concern; SQLite tidak memberi role-based security. Karena itu tamper-evidence memakai triggers, signed artifacts, custody/witness, dan startup verification — bukan klaim tamper-proof.
- Redaction/permission reporting tetap consumer concern. Ledger/chain tidak menyimpan secret plaintext; actor cost visibility/attachment access tidak diperluas oleh lineage metadata. Untuk actor `cost_hidden`, digest yang merupakan cost-derived surrogate dari cost-bearing rows juga tidak boleh di-emission; consumer harus redact seluruh field digest terkait atau memakai verified redacted artifact. Internal verifier berwenang tetap dapat recompute.

### 11.3 Owner decisions yang tetap terbuka

Dokumen ini tidak memutuskan:

1. apakah XG-22 dibuka untuk implementation;
2. schema target/version final dan sequencing terhadap lane post-migration lain;
3. runtime ownership/remediation model XG-19 untuk global idempotency registry/rowid highwater allocator;
4. apakah enforcement application-helper yang dipersyaratkan diimplementasikan sebagai refactor besar dalam satu lane atau bertahap;
5. production/rehearsal numeric thresholds untuk batch size, wall-clock, memory, disk, freeze slack;
6. kapan operational cutover atau production GO boleh terjadi.

## 12. Backfill/rehearsal fixture contract

Fixture synthetic harus cukup untuk membuktikan seluruh state machine tanpa production artifact nyata. Fixture generator deterministic, signed/tagged `environment='fixture'` atau `rehearsal'`, dan tidak pernah valid production.

Fixture minimum:

| ID | Isi | Oracle expectation |
|---|---|---|
| XL-F01 | small copy-forward chain valid: boundary/baseline/partition/lineage/ordinal/key handoff | migration seal pass; lineage count/digest exact |
| XL-F02 | copied rows semua partition classes termasuk physically copied `REJECT_QUARANTINED` rehearsal | classes preserved; no activity effect; production quarantine nonzero still fail production gate |
| XL-F03 | exact-at-`E0`, late-backdated represented/unrepresented, reference parent, archive-only complement | no double-count; archive-only absent exact lineage |
| XL-F04 | transfer movement pair/highwater N | allocator first runtime movement `N+1` |
| XL-F05 | sale/payment/return/receivable/journal/opname/reference/attachment/approval write matrix | write coverage exact; provenance `EXACT_NEW` |
| XL-F06 | audit pre/post genesis dan terminal archive chain | chain positive valid; copied audit rows lineage-not-chain, post-genesis chain-not-lineage, interval `(A_N,G]` kosong; export no partial |
| XL-F07 | concurrent writers/multi-page cursor | sequence/ordinal contiguous; snapshot mismatch error exact |
| XL-F08 | mutable lifecycle same logical identity multiple ledger rows | lineage single physical mapping, lifecycle ledger ordered |
| XL-F09 | malformed/timezone/postdated entity policy rows | upstream policy consumed, no agent-invented correction |
| XL-F10 | production-shaped scale distribution dari copy-forward rehearsal fixture bila tersedia | memory bounded; batch/disk/wall-clock measured; tidak ada `.all()` full companion |
| XL-F11 | restore/backup/incarnation fixture | migration input bound to correct installation/database incarnation; wrong incarnation fail |
| XL-F12 | wrong environment fixture masquerading production | fail-closed environment mismatch |

Rehearsal production-shaped hanya sah pada copy produksi nyata setelah WS-04 sequencing/owner gate. Synthetic scale evidence tidak menggantikan rehearsal itu.

## 13. Negative test matrix wajib

Implementation lane harus memiliki red-to-green tests berikut sebelum dapat menyebut contract-complete pada fixture:

1. missing/wrong version/wrong digest/wrong environment untuk setiap input artifact;
2. signature/trust/key epoch/witness/custody mismatch; private key absence verified in artifacts/logs;
3. companion count mismatch, missing row, extra row, duplicate logical identity, duplicate physical key;
4. companion `EXACT_NEW`, null original source pada migration row, archive-only install attempt, unknown reason code;
5. target physical row missing, key encoding/collation mismatch, copied row altered after companion digest;
6. ordinal `N` reuse, `N+1` duplicate, `N+2` gap, highwater downgrade, allocator row missing/double, wrong manifest digest;
7. direct raw SQL write bypass registry; unknown table; new write path absent registry; wrong write-path id;
8. business row without ledger, ledger without business row, lineage without ledger link, ledger/lineage commit tetapi audit chain absent untuk audit-visible mutation;
9. rollback after allocation/business/audit insert: no committed rows/advance/gap;
10. sequence reuse/gap/non-dense commit order, mutation instance replay, commit group non-dense intra-order;
11. audit chain wrong predecessor, chain gap/reuse, wrong payload digest, altered redaction class, audit event without chain, chain without audit event, wrong archive terminal;
12. migration crash matrix XL-C01..XL-C13;
13. wrong actor/session/device/installation/window/expired authorization/schema target/implementation digest;
14. activation attempted before seal, before first-write proof, or with wrong runtime registry digest;
15. canonical vectors: object key order, array order, NFC, undefined/nonfinite/float rejection, integer boundary, null vs absent, trailing newline;
16. permission/redaction: cost hidden tidak menerima cost surrogate/hash, attachment bytes/private path tidak bocor, approval secret/code material tidak masuk payload digest;
17. backup/restore wrong incarnation, wrong database instance, post-cutover rollback ambiguity;
18. unbounded `.all()`/memory regression static guard atau dynamic memory evidence failure.

Error harus machine-readable dan versioned. Nama exact boleh implementation-defined dalam registry error schema, tetapi oracle harus memetakan setiap case ke satu code stable; string prose saja tidak cukup.

## 14. Acceptance oracle

`exact-federation-oracle-report.v1` adalah independent verifier output. Ia tidak boleh memakai mutation composer runtime sebagai source of truth. Inputnya: exact DB read-only snapshot, input/authorization/migration report artifacts, upstream artifact set, write-path registry, fixture expectations, dan environment tag.

Oracle checks minimum:

| Check | Pass exact |
|---|---|
| schema/object inventory | federation tables/index/triggers/constraints exact; no unexpected mutable federation evidence table |
| genesis binding | ledger sequence 1, genesis audit chain, allocator highwater N, exactGenesisDigest/input digests consistent |
| migration/runtime separation | no migration rows class `EXACT_NEW`; runtime rows `sequence>1`; lineage install modes exact |
| lineage completeness | untuk migration-time subset: companion↔installed migration rows↔physically copied target rows count/digest equality, termasuk migration-copied audit rows. Untuk post-activation oracle: runtime physical report-relevant rows exactly match `EXACT_NEW` runtime lineage rows; post-genesis audit events use chain linkage instead of runtime lineage; genesis/copied audit classification follows audit highwater rule; and no report-relevant physical row is unclassified. No missing/extra/mismatch |
| ledger integrity | dense committed sequences, commit groups dense, mutation instance unique, payload digests recompute |
| write coverage | registry static/dynamic coverage complete; no unknown write/table; rollback atomicity pass |
| ordinal continuity | highwater N input, first runtime N+1, no reuse/gap/collision in committed movement ordinals |
| audit continuity | archive terminal→exact genesis→post-genesis chain valid; audit/ledger one-to-one |
| canonical/wire | golden vectors pass; artifact bytes/digests recompute; decimal-string wire exact |
| authorization boundary | execution evidence matches signed authorization; activation barrier separate and unclaimed |
| crash/idempotency | XL-C01..XL-C13 pass on fixture/rehearsal harness |
| scale boundedness | streaming/batched memory evidence within measured envelope; no unbounded full materialization |

Oracle output memuat pass/fail per check, evidence refs/digests, row counts, sequence/highwater, negative test ids, environment, implementation commit/package digest, dan oracle version. `PASS` pada fixture berarti **contract fixture-pass**, bukan production readiness. Production acceptance masih membutuhkan production artifact nyata, WS-04 rehearsal, owner gates XG-19/XG-22 dan program gates lain, bridge integration, serta owner/program decision.

## 15. Implementation slices aman untuk lane berikutnya

Bila owner membuka XG-22, implementation harus serial TDD satu writing context:

1. canonical/hash/identity types + golden vectors + fixture artifact readers;
2. write-path registry schema/static scanner/oracle skeleton;
3. logical DDL additive migration + append-only/allocator triggers pada disposable DB;
4. migration input/authorization verifier + fail-closed negative fixtures;
5. genesis installer + audit chain first row;
6. streaming companion consumption/batched migration state/recovery;
7. ordinal allocator + first-write proof;
8. runtime mutation composer + write-path integration bertahap per family;
9. dynamic coverage/rollback/concurrency tests;
10. migration report/control export/cleanup;
11. independent oracle + negative matrix lengkap;
12. production-shaped rehearsal evidence hanya setelah owner/WS-04 gate.

Tidak ada parallel write subagent. Tidak ada dependency baru tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.

## 16. Out of scope

- Operational resolution returnable sale/opname/cash/fraud/clearing milik upstream lanes.
- Perubahan upstream producer artifact schemas kecuali amendment lintas workstream eksplisit.
- EM6 streaming, copy-forward executor, baseline derivation, federated router/report families.
- Backup encryption/key custody architecture di luar refs/verification boundary.
- Owner decision atau production migration/cutover GO.
- Klaim implementation-ready. Contract ini menutup ambiguity desain XG-22 pada level spesifikasi; implementation gate tetap tertutup sampai owner authorization dan artifact/gates nyata terpenuhi.

## 17. Verdict desain

Dokumen ini memberi contract executable-level untuk XG-22: logical DDL, canonical hash/wire, migration state machine, companion consumption, ordinal allocator, first-write proof, write-path coverage, audit chain continuity, crash/idempotency, authorization boundary, negative tests, fixtures, dan acceptance oracle.

Verdict tetap:

- **implementation gate:** CLOSED sampai Patrick/owner secara eksplisit membuka XG-22 dan dependency gates relevan;
- **production migration GO:** tidak diberikan;
- **operational cutover GO:** tidak diberikan;
- **fixture implementation:** boleh direncanakan hanya setelah freeze dibuka dan tetap environment-tagged.
