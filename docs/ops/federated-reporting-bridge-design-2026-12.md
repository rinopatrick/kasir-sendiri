# Desain WS-03e: federated exact reporting bridge — kontrak R3

Tanggal: 2026-12-18
Status: **design-only; kontrak normatif R3 terintegrasi; bukan izin implementasi dan bukan production GO**
Batas lane: dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

Dokumen ini adalah rewrite authoritative menyeluruh. Ia menggantikan seluruh kontrak federated bridge sebelumnya, termasuk overlay §0A R2 dan semua prose lama yang bertentangan. Tidak ada appendix lama yang normatif. Bila dokumen lain masih memakai istilah lama, mapping di section 2–3 yang menentukan interpretasi; bila mapping tidak cukup, implementation STOP fail-closed.

## 0A. Amendemen rekonsiliasi lintas-desain 2026-12

Subsection ini normatif dan mempertajam mapping R3 tanpa mengubah arsitektur bridge.

1. `E0` adalah simbol canonical economic/business-effect cutoff UTC lintas program. `T0econUtc` dalam wire/provenance federated-v2 adalah spelling alias exact untuk nilai `E0`; keduanya tidak pernah berbeda. Referensi upstream `T0`/`T0Utc` adalah alias historis yang harus diterjemahkan ke `E0` sebelum comparison. `H_T` tetap typed ingestion/membership boundary per table; comparison timestamp↔ingestion boundary dilarang.
2. Federated-v2 tidak memakai `COPY_FORWARD_ACTIVITY` atau `QUARANTINED` sebagai partition class. Bila label itu muncul pada compatibility/read-model lama, translation satu-satunya adalah `COPY_FORWARD_ACTIVITY := physically copied EXACT_ACTIVITY_COPY` dan `QUARANTINED := REJECT_QUARANTINED`; label tersebut tidak pernah menjadi output upstream, tidak disimpan sebagai authoritative partition, dan tidak mengubah exactly-once semantics.
3. Dependency artifact exact yang diverifikasi sebelum crossing adalah: boundary manifest, `copyforward-baseline-artifact.v1`, membership oracle refs bila dipakai verifier, `copyforward-row-partition-manifest.v1`, `copyforward-logical-lineage-companion.v1`, `copyforward-movement-ordinal-manifest.v1`, registry/canonicalization/schema refs, dan projection manifest. Absence/version/hash mismatch => scope report terdampak fail-closed.
4. Manifest ordinal diproduksi dalam dua peran non-circular: WS-03c memproduksi semantic movement-ordering proof atas archive universe; WS-03d mem-finalize dan men-sign `copyforward-movement-ordinal-manifest.v1` terhadap snapshot/copy/key registry. Runtime exact allocator memulai ordinal berikutnya pada `N+1` dan enforcement proof berada di luar bridge.
5. Sebelum artifact upstream nyata ada, lane bridge hanya boleh membangun parser, oracle, fixture, projection contract, router contract, dan synthetic signed fixtures. Itu implementation/fixture evidence, bukan production bridge evidence. Production evidence harus terikat pada production frozen snapshot/copy/provenance dan menjadi gate operational cutover/closure attestation, bukan input circular pre-cutover boundary signature.

Sumber normatif lintas workstream yang dikonsumsi tanpa diedit:

- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` v1.1, khususnya canonical boundary `E0`, partition registry, baseline artifacts, manifest, dan production bridge requirement;
- `docs/ops/copy-forward-engine-design-2026-12.md` section 20, khususnya `CF-TIME-1`, ingestion/membership boundary `H`, partition manifest, baseline equations, key/highwater registry, dan finalization journal;
- `docs/ops/cross-cutoff-domain-closure-2026-12.md` untuk closure grain accounting/inventory/clearing/receivable/cash/opname;
- `docs/reviews/federated-bridge-adversarial-r2-2026-12.md` sebagai daftar serangan yang ditutup oleh kontrak ini.

## 1. Arsitektur dan keputusan yang tidak boleh dilanggar

```text
sealed legacy archive read-only
  → deterministic archive exact projection builder
  → content-addressed projection artifact + projection manifest
  → boundary/copy-forward artifacts yang diverifikasi
  → boundary-aware federated report router
      ├─ archive leg: projection artifact immutable
      └─ exact leg: exact operational DB dalam snapshot/epoch konsisten
```

Keputusan inti:

1. **Tidak ada SQL union mentah** antara legacy floating/REAL dan exact integer units. Archive facts dinormalisasi ke integer minor/scale-6 dalam projection artifact sebelum router membacanya.
2. **Dua boundary orthogonal.** `T0econUtc` adalah business/effect cutoff; `H_T` adalah ingestion/membership boundary vector per table pada frozen snapshot. Keduanya tidak pernah dibandingkan lintas type.
3. **Baseline adalah genesis state/proof, bukan activity row.** Baseline tidak pernah menjadi baris journal/movement/payment/opname activity.
4. **Exactly-once berdasarkan logical fact identity dan partition lineage**, bukan timestamp atau lokasi physical copy. `REFERENCE_COPY` dan `BASELINE_EFFECT` yang physically copied tidak dihitung ulang sebagai hot exact activity.
5. **State non-additive direkonstruksi dengan algebra per family.** Running balance, balance sheet, inventory moving average, clearing FIFO, receivable state, cash position, dan opname variance tidak boleh menjumlahkan saldo final archive+exact.
6. **Exact leg mutable memakai epoch/snapshot commitment.** Ia tidak berpura-pura menjadi immutable artifact.
7. **Fail-closed machine-readable.** Manifest invalid, projection incomplete, partition gap/overlap/quarantine dalam universe, precision tidak cukup, snapshot inconsistency, artifact corrupt, audit chain break, atau export tidak atomic menghentikan output sebelum rows/file valid diberikan.
8. **Oracle correctness adalah full-history/full-conversion independent evaluator** pada fixture; production memakai reconciliation artifacts independent, bukan kode router yang sama.
9. **Bridge read-only.** Ia tidak menyelesaikan operational sales-return, opname posting, cash closure, fraud closure, atau migration/copy-forward execution. Ia mengkonsumsi artifacts/lineage yang sah.

## 2. Temporal lexicon lintas WS yang sinkron

### 2.1 Istilah canonical

| Istilah R3 | Type | Definisi exact | Relasi upstream |
|---|---|---|---|
| `T0econUtc` | instant UTC integer microseconds | business/effect cutoff inclusive-exact. Row dengan canonical business/effect time tepat nilai ini masuk exact/copy-forward candidate, bukan opening baseline. | byte-equal dengan `E0` pada archive-boundary dan copy-forward |
| `B0` | business calendar date ordinal dalam `businessTimezone` (ISO date ordinal, bukan instant) | business date boundary hasil timezone compiler | sama dengan `B0` boundary manifest |
| `H_T` | typed boundary vector entry per table `T` | ingestion/membership evidence pada frozen snapshot `S_final`: integer highwater, membership digest, tuple membership digest, atau mutable full refresh sesuai boundary union | sama dengan `H`/per-table boundary pada copy-forward/boundary |
| `E0` | instant UTC integer microseconds | economic continuity instant untuk baseline genesis. **Dalam v2 `E0 := T0econUtc`.** Tidak ada transformasi baseline terpisah. | menunjuk langsung baseline `E0` upstream |
| `economicAtUtc` | instant/date ordinal canonical per entity | waktu efek bisnis menurut `CF-TIME-1` dan temporal precedence table | sama dengan business/effect time upstream |
| `postedAtUtc` | instant canonical/null | waktu posting domain bila berbeda dari effect time | upstream temporal evidence |
| `ingestionPosition` | typed key dalam ordering/membership table | posisi physical/ingestion untuk ordering atau membership, bukan instant UTC | bagian `H_T`, registry key/highwater |
| `exactMutationSequence` | positive integer monotonik exact DB | posisi commit dalam mutation ledger exact pasca-cutover | exact-side continuation setelah final copy/highwater |
| `knowledgeAt` | exact mutation/visibility position | batas pengetahuan untuk reconstruction; default adalah epoch snapshot query | baru untuk bridge |

`T0econUtc` tidak boleh dibandingkan dengan `ingestionPosition`. `H_T` tidak boleh dibandingkan dengan timestamp. Setiap comparison wajib memakai type dan collation/ordering version yang dinyatakan registry.

### 2.2 Business-time canonicalization

Bridge memakai `CF-TIME-1` tanpa variasi:

- datetime operational: ISO-8601 `YYYY-MM-DD[T ]HH:MM:SS`, fractional seconds 0–6 digit, zona `Z` atau offset `±HH:MM`; datetime tanpa zona invalid kecuali kolom memang date-only;
- date-only: `YYYY-MM-DD`, dibandingkan sebagai calendar date ordinal nominal ISO, bukan instant midnight UTC/lokal;
- canonical instant integer microseconds UTC; original string tetap byte-identical untuk audit;
- offset dinormalisasi ke UTC; trimming/inference/corrective parsing dilarang;
- malformed, missing timezone pada datetime, mixed grammar, impossible year/range masuk `REJECT_QUARANTINED` dengan `UNRESOLVED_MALFORMED_TIME`;
- valid postdated values tidak dikoreksi; eligibility postdated ditentukan matrix entity versioned.

`federated-v2` mengevaluasi business date, as-of date, aging day, checkpoint daily/monthly, dan `B0` pada `businessTimezone` manifest. Production default compiler upstream adalah local midnight `Asia/Jakarta`; bila manifest memakai timezone/offset transition policy lain, router harus validate policy version atau fail. `utcOffsetTransitionPolicy` valid hanya:

1. `fixed-offset-v1`: offset manifest constant untuk seluruh query range;
2. `iana-tzdb-v1`: timezone database version manifest dipakai deterministic.

Tidak ada fallback timezone host/server.

Date-only business fields tidak pernah dibandingkan langsung dengan instant `T0econUtc`. Classification memakai `B0` ordinal: date ordinal `<B0` berada sebelum boundary dan date ordinal `>=B0` adalah exact/copy-forward candidate secara ekonomi. Instan datetime tetap dibandingkan dengan `T0econUtc` dalam microseconds UTC. Production midnight compiler membuat kedua axis konsisten; non-midnight production memerlukan owner amendment upstream.

### 2.3 Ownership dan classification dua-axis

Ownership physical serving ditentukan oleh partition/copy lineage dan mutation ledger, bukan business date saja:

- archive-source rows pada `S_final` mempunyai upstream partition tepat satu: `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, atau `REJECT_QUARANTINED`;
- post-cutover facts baru yang tidak ada di `S_final` mempunyai bridge class `EXACT_NEW` dan exact mutation lineage;
- row exact-at-`T0econUtc` adalah exact/copy-forward candidate economically, tetapi serving/dedupe tetap ditentukan partition manifest/logical identity.

Query classification:

| Class | Bukti wajib |
|---|---|
| `ARCHIVE_ONLY` | semantic universe query tidak memerlukan exact/live state **dan** constraint proof menunjukkan exact leg tidak dapat memuat serving facts dalam universe |
| `EXACT_ONLY` | semantic universe query tidak menyentuh archive/baseline/copy lineage **dan** constraint proof menunjukkan archive leg tidak dapat memuat serving facts dalam universe |
| `CROSSING` | selain itu, atau setiap kali proof absence tidak tersedia |

Constraint proof harus machine-checkable per endpoint/filter. Tanpa proof, router memilih `CROSSING`; bila crossing tidak dapat dibuktikan exactly-once, fail-closed.
## 3. Partition, identity, lineage, dan ordinal canonical

### 3.1 Vocabulary partition sinkron

Bridge tidak memakai enum lama `COPY_FORWARD_ACTIVITY`/`QUARANTINED`. `partition_rows` di projection adalah complete row-classification view untuk report-relevant archive rows: rows yang physically copied memakai row-level signed upstream manifest; rows yang tidak copied hanya boleh diberi `ARCHIVE_ONLY_DETAIL` setelah set-difference projection-vs-copied exact cocok dengan archive-only complement count/digest/highwater pada manifest. Bila complement proof tidak cukup untuk derivation row-level, builder fail-closed; implementer tidak boleh infer diam-diam. Production final upstream mengharuskan unresolved quarantine nol; semantics containment bridge berlaku untuk rehearsal/partial artifact dan untuk fail-closed bila nonzero quarantine muncul. Mapping authoritative:

| Upstream | Bridge R3 | Consumer semantics |
|---|---|---|
| `EXACT_ACTIVITY_COPY` | `EXACT_ACTIVITY_COPY` | effect/activity apply tepat satu kali |
| `BASELINE_EFFECT` + `ALREADY_REPRESENTED_IN_T0_BASELINE` | `BASELINE_EFFECT` | lineage/proof saja; zero additional effect |
| `BASELINE_EFFECT` + `LATE_BACKDATED_NOT_IN_T0_BASELINE` | `BASELINE_EFFECT` | adjustment post-baseline tepat satu kali |
| `REFERENCE_COPY` | `REFERENCE_COPY` | parent/FK/evidence/live anchor; bukan activity baru |
| `ARCHIVE_ONLY_DETAIL` | `ARCHIVE_ONLY_DETAIL` | authoritative hanya di archive/projection |
| `REJECT_QUARANTINED` | `REJECT_QUARANTINED` | unresolved/malformed/conflicting; fail-closed |
| tidak ada pada upstream manifest | `EXACT_NEW` | fact baru exact setelah cutover |

### 3.2 Canonical identity dan lineage

Identity adalah object typed `canonical-source-identity.v1`: `{table,keyEncoding:"CFRVE-1",keyParts[],collation:"BINARY",keySha256}`; `sourceRowId` singular tidak valid. `logicalFactIdentity` adalah `lfiv1:` + SHA-256 canonical report JSON atas `{identityVersion,originSystem,table,keyParts,keyEncoding,snapshotOrGenesisDigest}`. Legacy rows memakai frozen snapshot digest; exact-new memakai exact genesis digest yang terikat boundary manifest. `exactGenesisDigest=SHA256("report-exact-genesis-v1"||canonicalReportJson({boundaryManifestSha256,rowPartitionManifestSha256,baselineArtifactSha256,movementOrdinalManifestSha256,exactSchemaVersion,migrationArtifactSha256}))`; digest ini berubah bila artifact binding berubah dan bukan timestamp. `copyLineageDigest` memakai canonical report JSON atas seluruh lineage fields selain digest itu sendiri. Correction/reversal adalah logical fact baru yang menunjuk parent.

Setiap serving fact menyimpan `originalSourceIdentity` (null hanya `EXACT_NEW`), `physicalCopyIdentity`, `logicalFactIdentity`, `lineageParentIdentity`, `partitionClass`, `reasonCodes[]`, `servingOwner`, `originOwner`, dan `copyLineageDigest`. Exact DB wajib mempunyai append-immutable `federation_lineage`; projection-only metadata tidak cukup.

### 3.3 Exactly-once precedence

Dedupe pada `logicalFactIdentity` setelah actor-universe filter dan sebelum totals/pagination. `ACTIVITY`: `BASELINE_EFFECT` represented dan `REFERENCE_COPY` suppressed, late-backdated apply once. `POINT_IN_TIME_STATE`: effect mengikuti algebra, reference no-effect. `STATE_SET`: exact/live copy precedence atas archive copy. `CASE_DETAIL` opname: exact/live precedence, archive tetap provenance. Evidence export boleh membaca reference/baseline sebagai evidence berlabel. Duplicate output sesudah precedence adalah corruption; duplicate physical yang resolved precedence bukan corruption. Manifest/report membawa count+digest per `(table,partitionClass)` sebelum precedence dan total output sesudah precedence.

### 3.4 `canonicalMovementOrdinal`

Positive integer total order untuk valuation/stock-card. WS-03d/WS-03c companion artifact `copyforward-movement-ordinal-manifest.v1` wajib: algorithm version, snapshot digest, mapping row→ordinal, count/highwater `N`, ordering proof version, digest/signature. Archive-source movement rows dense `1..N` oleh ordering proof authoritative. Exact runtime mutation ledger mengalokasikan `N+1` onward untuk new logical movement; copy rows tidak menerima ordinal baru. Backdated exact rows tidak disisipkan ke masa lalu; ordinal adalah knowledge/posting order sedangkan inclusion memakai `economicAt`. Collision/gap/missing/highwater mismatch fail-closed. Tanpa artifact ini inventory/kartu stok/opname belum implementation-ready.

## 4. State reconstruction algebra per family

### 4.1 Knowledge semantics

Default report adalah retrospective economic state as known at query snapshot: semua serving facts actor-visible yang lolos filter non-temporal, `economicAt<=A`, dan committed pada/ sebelum `exactStateEpoch` query ikut eligible; application order adalah ordering family versioned. Backdated rows yang diposting kemudian termasuk saat query sekarang. `asKnownAt` tidak ada di v2. `physicalState(P)` memakai ingestion/mutation position dan tidak disamakan dengan economic state. `P` bukan scalar global: ia adalah vector `(table,typedPosition)` dengan satu posisi per table menurut `H_T` untuk archive-source rows atau exact mutation sequence untuk exact rows. Tidak ada comparison atau merge ordering yang menganggap seluruh database berada pada satu ingestion scalar.

### 4.2 Baseline continuity

`E0 := T0econUtc`; baseline upstream pada `T0econUtc` adalah satu-satunya migration genesis. Tidak ada transformasi baseline terpisah. Reconstruction bersifat forward-only; state transition tidak pernah diinvert dengan mengurangkan baseline `E0`.

```text
bila A >= T0econUtc:
  anchor = migration baseline at T0econUtc
  state_report(A) = replay forward dari anchor dengan serving effects berkaitan

bila A < T0econUtc:
  anchor = original opening genesis atau checkpoint terverifikasi tertinggi <=A
  state_report(A) = replay forward dari anchor itu dengan serving effects berkaitan
```

Range report memakai opening tepat sebelum `from`, activity dalam range, closing replay forward. `MIGRATION_BASELINE_EFFECT` dan `ORIGINAL_OPENING_ACTIVITY` adalah lineage berbeda yang explicit; migration baseline bukan anchor untuk state sebelum `T0econUtc`.

### 4.3 Algebra family

- **Accounting:** signed bigint per dimension. Running order `(documentDateOrdinal,postedAtUtcMicros,journalNo,journalId,lineNo,logicalFactIdentity)`. Reversal/correction fact baru, parent tidak dihapus.
- **Inventory:** state `(itemId,locationId)` menyimpan `qtyScaled`, `costNumeratorMinor`, `costedQtyScaled`, `costSumMinor`, residual rational. Depleted-to-zero reset memakai denominator canonical positive `1000000` dengan numerator/cost sum nol. Apply order `canonicalMovementOrdinal`. `valueMinorRounded=divRoundTiesAwayFromZero(costNumeratorMinor*qtyScaled,costedQtyScaled)`; scale-6 cancel. BigInt intermediate; output outside int64 => `REPORT_NUMERIC_OVERFLOW`. Negative/depleted/unvalued/zero denominator exception fail bila conservation tidak terbukti. Transfer satu group signed per location.
- **Clearing:** unresolved lots per `(location,channel,bank,lotDate,lotIdentity)`; `lotIdentity` adalah logical identity line debit pembuka lot. FIFO opening order adalah accounting ordering key line pembuka `(documentDateOrdinal,postedAtUtcMicros,journalNo,journalId,lineNo,logicalFactIdentity)`; consumption memakai accounting ordering key line credit/reversal. No netting, no bucket union.
- **Receivable:** state machine per invoice logical identity; `outstanding=initial-represented allocations-unrepresented exact allocations-cancellations±corrections`. Exact/live precedence; aging calendar-day ordinal dalam timezone manifest.
- **Opname:** book state adalah physical inventory state pada `highwaterMovementOrdinal`, direplay dari genesis/checkpoint terverifikasi yang coverage ordinal-nya memuat highwater itu; checkpoint tidak boleh menambahkan ulang effects yang sudah tercakup. Posted adjustment exact adalah movement baru berordinal exact. Active-at-freeze strategy adalah owner/upstream artifact, bukan keputusan bridge.
- **Cash:** dimension `(account,location,bank,channel,cashSession)` dipertahankan walau null. Flow additive; opening/closing position replay. Open-session baseline/copy evidence absent => fail-closed.

## 5. Numeric, canonical hash, dan wire representation

### 5.1 Wire scalar exact

`federated-v2` memakai decimal strings: `moneyMinor` integer decimal signed; `quantityScale6`/`percentScale6`/`costScale6` integer decimal scaled ×10^6; rational object `{numerator,denominator}` untuk internal cost. Tidak ada IEEE float untuk nilai exact. Legacy numeric aliases hanya `legacy-v1`, deprecated, tidak valid crossing/oracle/hash.

`report-federation-canonical-json-sha256-v1`: UTF-8 tanpa trailing newline; object keys sorted UTF-16 code-unit; array order semantic input dan tidak disortir kecuali schema sorted-set; integers/bigints decimal strings canonical; strings Unicode NFC dengan escaping JSON deterministic; `null` explicit; `undefined` dan non-integer/float dilarang. Domain ini terpisah dari canonical EM6/boundary; digest tidak boleh di-reuse lintas domain tanpa label algorithm.

Golden vectors wajib:

| Vector | Canonical bytes | SHA-256 |
|---|---|---|
| RFCJ-EMPTY | `{}` | `44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a` |
| RFCJ-TYPES | `{"a":"1","b":[true,null,"x"],"c":"-2"}` | `29fd91e61c2d817e6054277e2e4cdbb3fa8b442c5d61a9d8ca03c6b69c20cc1b` |
| RFCJ-ARRAY-ORDER | `{"a":["z","a"]}` | `fd89c79d5ea36d449dcf32fcd89a0aca6f909c3abcc7589f4f91902d4f9476f5` |
| RFCJ-NFC | `{"label":"café"}` UTF-8 NFC | `2d7fba14f0a7cffed454bc268d791c0f32d11f62946998a323087ccf5df29075` |

CSV canonical: UTF-8 no BOM, CRLF, RFC-4180 quoting, decimal canonical, empty field hanya null/unknown dengan presence metadata, leading apostrophe untuk cell mulai `= + - @`, digest atas final bytes.

### 5.2 Signed integer/rounding exact

`divRoundTiesAwayFromZero(n,d)`, `d>0`: `q=floor((2*abs(n)+d)/(2*d)); result=sign(n)*q`. Semua intermediate BigInt/arbitrary precision. SQLite tidak boleh promote ke REAL. Negative quantities signed exact. Residual adalah rational signed `(roundedValue-exactValue)` yang disimpan numerator/denominator; karena itu `exactValue=roundedValue-residual` dan conservation per movement dapat direcompute byte-exact.

## 6. Logical DDL executable

Semua digest lowercase hex 64; timestamps microseconds UTC integer; date ordinal integer days; `_minor`/`_scaled` signed 64-bit; collation `BINARY`. Implementation boleh menambah columns/index, tidak boleh mengurangi semantic contract. Field query-critical tidak boleh opaque JSON.

### 6.1 Projection artifact minimum

```sql
CREATE TABLE partition_rows(
 table_name TEXT NOT NULL,
 key_sha256 TEXT NOT NULL CHECK(length(key_sha256)=64),
 canonical_key_json TEXT NOT NULL,
 partition_class TEXT NOT NULL CHECK(partition_class IN('EXACT_ACTIVITY_COPY','BASELINE_EFFECT','REFERENCE_COPY','ARCHIVE_ONLY_DETAIL','REJECT_QUARANTINED')),
 reason_codes_json TEXT NOT NULL,
 ingestion_key_json TEXT NULL,
 origin_owner TEXT NOT NULL CHECK(origin_owner='archive'),
 logical_fact_identity TEXT NOT NULL,
 row_digest TEXT NOT NULL,
 PRIMARY KEY(table_name,key_sha256)
) STRICT;

CREATE TABLE financial_line_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,
 logical_fact_identity TEXT NOT NULL UNIQUE,
 journal_id TEXT NOT NULL,line_no INTEGER NOT NULL CHECK(line_no>0),journal_no TEXT NOT NULL,
 account_id TEXT NOT NULL,location_id TEXT NULL,counterparty_type TEXT NULL,counterparty_id TEXT NULL,
 item_id TEXT NULL,origin_location_id TEXT NULL,payment_channel_code TEXT NULL,bank_id TEXT NULL,cash_session_id TEXT NULL,
 source_line_identity TEXT NULL,transfer_reference TEXT NULL,tax_dimensions_json TEXT NULL,
 document_date_ordinal INTEGER NOT NULL,posted_at_utc_micros INTEGER NULL,
 debit_minor INTEGER NOT NULL CHECK(debit_minor>=0),credit_minor INTEGER NOT NULL CHECK(credit_minor>=0),
 reversal_of_logical_identity TEXT NULL,correction_of_logical_identity TEXT NULL,
 lineage_json TEXT NOT NULL,reference_snapshot_digest TEXT NOT NULL,row_digest TEXT NOT NULL,
 CHECK(debit_minor=0 OR credit_minor=0)
) STRICT;

CREATE TABLE movement_facts(
 canonical_movement_ordinal INTEGER PRIMARY KEY CHECK(canonical_movement_ordinal>0),
 canonical_key_sha256 TEXT NOT NULL UNIQUE,logical_fact_identity TEXT NOT NULL UNIQUE,
 item_id TEXT NOT NULL,business_date_ordinal INTEGER NOT NULL,
 economic_at_utc_micros INTEGER NOT NULL,created_at_utc_micros INTEGER NULL,
 transfer_group_key TEXT NULL,reversal_of_logical_identity TEXT NULL,correction_of_logical_identity TEXT NULL,
 lineage_json TEXT NOT NULL,reference_snapshot_digest TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;

CREATE TABLE movement_location_deltas(
 canonical_movement_ordinal INTEGER NOT NULL REFERENCES movement_facts(canonical_movement_ordinal),
 item_id TEXT NOT NULL,location_id TEXT NOT NULL,
 qty_delta_scaled INTEGER NOT NULL,
 cost_exact_numerator_minor INTEGER NOT NULL,cost_exact_denominator INTEGER NOT NULL CHECK(cost_exact_denominator>0),
 cost_delta_minor INTEGER NOT NULL,rounding_residual_numerator INTEGER NOT NULL,
 rounding_residual_denominator INTEGER NOT NULL CHECK(rounding_residual_denominator>0),
 row_digest TEXT NOT NULL,
 PRIMARY KEY(canonical_movement_ordinal,location_id)
) STRICT;
```
```sql
CREATE TABLE receivable_document_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,logical_fact_identity TEXT NOT NULL UNIQUE,
 invoice_logical_identity TEXT NOT NULL,customer_id TEXT NOT NULL,origin_location_id TEXT NULL,
 document_date_ordinal INTEGER NOT NULL,due_date_ordinal INTEGER NULL,
 status TEXT NOT NULL CHECK(status IN('open','partial','paid','cancelled','reversed','unknown')),
 original_amount_minor INTEGER NOT NULL CHECK(original_amount_minor>=0),
 lineage_json TEXT NOT NULL,reference_snapshot_digest TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE receivable_allocation_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,logical_fact_identity TEXT NOT NULL UNIQUE,
 payment_document_identity TEXT NOT NULL,allocation_sequence INTEGER NOT NULL CHECK(allocation_sequence>0),
 invoice_logical_identity TEXT NOT NULL,received_at_utc_micros INTEGER NOT NULL,amount_minor INTEGER NOT NULL,
 reversal_chain_json TEXT NOT NULL,lineage_json TEXT NOT NULL,row_digest TEXT NOT NULL,
 UNIQUE(payment_document_identity,allocation_sequence)
) STRICT;
CREATE TABLE opname_session_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,logical_fact_identity TEXT NOT NULL UNIQUE,
 session_id TEXT NOT NULL UNIQUE,location_id TEXT NULL,session_created_at_utc_micros INTEGER NOT NULL,
 activated_at_utc_micros INTEGER NULL,posted_at_utc_micros INTEGER NULL,status TEXT NOT NULL,
 lifecycle_json TEXT NOT NULL,lineage_json TEXT NOT NULL,reference_snapshot_digest TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE opname_line_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,logical_fact_identity TEXT NOT NULL UNIQUE,
 session_id TEXT NOT NULL REFERENCES opname_session_facts(session_id),line_no INTEGER NOT NULL CHECK(line_no>0),
 item_id TEXT NOT NULL,location_id TEXT NOT NULL,highwater_movement_ordinal INTEGER NOT NULL CHECK(highwater_movement_ordinal>0),
 counted_qty_scaled INTEGER NULL,book_qty_scaled INTEGER NULL,variance_qty_scaled INTEGER NULL,variance_amount_minor INTEGER NULL,
 lineage_json TEXT NOT NULL,reference_snapshot_digest TEXT NOT NULL,row_digest TEXT NOT NULL,UNIQUE(session_id,line_no)
) STRICT;
CREATE TABLE opname_observation_facts(
 canonical_key_sha256 TEXT NOT NULL PRIMARY KEY,logical_fact_identity TEXT NOT NULL UNIQUE,
 session_id TEXT NOT NULL REFERENCES opname_session_facts(session_id),line_no INTEGER NOT NULL,
 counted_at_utc_micros INTEGER NOT NULL,counted_qty_scaled INTEGER NOT NULL,observer_actor_id TEXT NULL,
 lineage_json TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE audit_event_facts(
 event_sequence INTEGER PRIMARY KEY CHECK(event_sequence>0),event_id TEXT NOT NULL UNIQUE,
 occurred_at_utc_micros INTEGER NOT NULL,ingestion_key_json TEXT NULL,actor_id TEXT NULL,device_id TEXT NULL,
 session_id TEXT NULL,location_id TEXT NULL,action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_key_sha256 TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL,predecessor_event_id TEXT NULL,predecessor_digest TEXT NULL,
 chain_mode TEXT NOT NULL CHECK(chain_mode='RETROACTIVE_BACKFILL'),
 boundary_lineage_json TEXT NOT NULL,redaction_class TEXT NOT NULL,attachment_refs_json TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE reference_snapshots(
 snapshot_digest TEXT NOT NULL PRIMARY KEY,
 reference_type TEXT NOT NULL,reference_key TEXT NOT NULL,valid_from_utc_micros INTEGER NOT NULL,
 valid_to_utc_micros INTEGER NULL,supersedes_snapshot_digest TEXT NULL,display_name TEXT NULL,code TEXT NULL,unit TEXT NULL,reference_payload_schema TEXT NOT NULL,snapshot_json TEXT NOT NULL,
 CHECK(valid_to_utc_micros IS NULL OR valid_to_utc_micros>valid_from_utc_micros)
) STRICT;
```

### 6.2 Baseline/checkpoint typed tables

```sql
CREATE TABLE baseline_inventory_items(
 item_id TEXT NOT NULL,location_id TEXT NOT NULL,qty_scaled INTEGER NOT NULL,
 cost_numerator_minor INTEGER NOT NULL,costed_qty_scaled INTEGER NOT NULL CHECK(costed_qty_scaled>0),cost_sum_minor INTEGER NOT NULL,
 residual_numerator INTEGER NOT NULL,residual_denominator INTEGER NOT NULL CHECK(residual_denominator>0),
 movement_ordinal_highwater INTEGER NOT NULL,row_digest TEXT NOT NULL,PRIMARY KEY(item_id,location_id)
) STRICT;
CREATE TABLE baseline_accounting_dimensions(
 -- SHA256("report-accounting-dimension-v1"||canonical JSON array fixed-order dimensi; NULL tetap JSON null typed)
 dimension_key_sha256 TEXT NOT NULL PRIMARY KEY,
 account_id TEXT NOT NULL,location_id TEXT NULL,counterparty_type TEXT NULL,counterparty_id TEXT NULL,item_id TEXT NULL,
 origin_location_id TEXT NULL,payment_channel_code TEXT NULL,bank_id TEXT NULL,cash_session_id TEXT NULL,
 source_line_identity TEXT NULL,transfer_reference TEXT NULL,tax_dimensions_json TEXT NULL,
 debit_minor INTEGER NOT NULL,credit_minor INTEGER NOT NULL,balance_minor INTEGER NOT NULL,journal_digest TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE baseline_clearing_lots(
 lot_identity TEXT NOT NULL PRIMARY KEY,location_id TEXT NOT NULL,payment_channel_code TEXT NOT NULL,bank_id TEXT NULL,
 lot_date_ordinal INTEGER NOT NULL,opening_logical_fact_identity TEXT NOT NULL,remaining_minor INTEGER NOT NULL,credit_excess_minor INTEGER NOT NULL DEFAULT 0,lot_digest TEXT NOT NULL
) STRICT;
CREATE TABLE baseline_receivable_open_items(
 invoice_logical_identity TEXT NOT NULL PRIMARY KEY,customer_id TEXT NOT NULL,origin_location_id TEXT NULL,document_no TEXT NOT NULL,
 initial_outstanding_minor INTEGER NOT NULL,net_allocations_minor INTEGER NOT NULL,cancellation_minor INTEGER NOT NULL,
 last_payment_at_utc_micros INTEGER NULL,due_date_ordinal INTEGER NULL,policy_snapshot_digest TEXT NOT NULL,journal_lineage_digest TEXT NOT NULL,row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE baseline_opname_lines(
 session_id TEXT NOT NULL,line_no INTEGER NOT NULL,item_id TEXT NOT NULL,location_id TEXT NOT NULL,
 movement_ordinal_highwater INTEGER NOT NULL,book_qty_scaled INTEGER NOT NULL,valuation_basis_json TEXT NOT NULL,row_digest TEXT NOT NULL,
 PRIMARY KEY(session_id,line_no)
) STRICT;
CREATE TABLE baseline_cash_sessions(
 session_id TEXT NOT NULL PRIMARY KEY,
 location_id TEXT NOT NULL,
 opened_at_utc_micros INTEGER NOT NULL,
 expected_cash_minor INTEGER NOT NULL,
 decomposition_json TEXT NOT NULL,
 decomposition_digest TEXT NOT NULL,
 lineage_json TEXT NOT NULL,
 row_digest TEXT NOT NULL
) STRICT;
CREATE TABLE baseline_artifact_index(
 family TEXT NOT NULL,grain_key_sha256 TEXT NOT NULL,algorithm_version TEXT NOT NULL,artifact_id TEXT NOT NULL,
 artifact_sha256 TEXT NOT NULL,input_digest TEXT NOT NULL,output_digest TEXT NOT NULL,equation_version TEXT NOT NULL,exception_digest TEXT NULL,
 PRIMARY KEY(family,grain_key_sha256)
) STRICT;
CREATE TABLE checkpoints(
 family TEXT NOT NULL,period_kind TEXT NOT NULL CHECK(period_kind IN('day','month','boundary','manual')),period_key TEXT NOT NULL,
 grain_key_sha256 TEXT NOT NULL,state_digest TEXT NOT NULL,payload_schema_version TEXT NOT NULL,payload_digest TEXT NOT NULL,
 row_count INTEGER NOT NULL CHECK(row_count>=0),PRIMARY KEY(family,period_kind,period_key,grain_key_sha256)
) STRICT;
```

Payload baseline/checkpoint tidak opaque. Baseline rows embedded memakai typed tables di atas. Checkpoint payload adalah content-addressed SQLite fragment `report-checkpoint-payload.v1` yang memakai DDL typed yang sama persis dengan baseline tables di atas plus `checkpoint_meta(checkpoint_key,boundary_manifest_sha256,baseline_artifact_sha256,state_anchor,source_digest)`; `checkpoints.payload_digest` hanya commitment canonical rows/fragment itu, bukan substitute schema. Fragment invalid/incomplete membuat checkpoint ignored fail-closed, bukan fallback silent ke partial state.
### 6.3 Exact DB contract minimum

```sql
CREATE TABLE federation_mutation_ledger(
 sequence INTEGER PRIMARY KEY CHECK(sequence>0),committed_at_utc_micros INTEGER NOT NULL,
 mutation_kind TEXT NOT NULL,table_name TEXT NOT NULL,primary_key_sha256 TEXT NOT NULL,
 logical_fact_identity TEXT NOT NULL,lineage_parent_identity TEXT NULL,
 economic_at_utc_micros INTEGER NULL,posted_at_utc_micros INTEGER NULL,movement_ordinal INTEGER NULL,
 payload_digest TEXT NOT NULL,actor_id TEXT NULL,device_id TEXT NULL,schema_version TEXT NOT NULL
) STRICT;
CREATE TABLE federation_lineage(
 physical_table TEXT NOT NULL,physical_key_sha256 TEXT NOT NULL,logical_fact_identity TEXT NOT NULL,
 original_source_identity_json TEXT NULL,
 partition_class TEXT NOT NULL CHECK(partition_class IN('EXACT_ACTIVITY_COPY','BASELINE_EFFECT','REFERENCE_COPY','EXACT_NEW','REJECT_QUARANTINED')),
 reason_codes_json TEXT NOT NULL,lineage_parent_identity TEXT NULL,copy_lineage_digest TEXT NULL,
 created_mutation_sequence INTEGER NOT NULL REFERENCES federation_mutation_ledger(sequence),
 PRIMARY KEY(physical_table,physical_key_sha256),UNIQUE(logical_fact_identity)
) STRICT;
CREATE TABLE federation_audit_chain(
 chain_sequence INTEGER PRIMARY KEY CHECK(chain_sequence>0),
 audit_event_id INTEGER NOT NULL UNIQUE,
 mutation_sequence INTEGER NOT NULL UNIQUE REFERENCES federation_mutation_ledger(sequence),
 event_id TEXT NOT NULL UNIQUE,
 occurred_at_utc_micros INTEGER NOT NULL,
 actor_id TEXT NULL,device_id TEXT NULL,session_id TEXT NULL,location_id TEXT NULL,
 action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_key_sha256 TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL,predecessor_digest TEXT NOT NULL,chain_digest TEXT NOT NULL,
 boundary_lineage_json TEXT NOT NULL,redaction_class TEXT NOT NULL,attachment_refs_json TEXT NOT NULL,
 row_digest TEXT NOT NULL
) STRICT;
```

Exact migration menulis genesis ledger row `sequence=1` dengan `mutation_kind="FEDERATION_GENESIS"`, `table_name="_federation"`, key/payload digest yang mengikat boundary/baseline/partition digests, dan logical identity genesis deterministic sehingga epoch tidak pernah null. Setiap report-relevant mutation menghasilkan exactly one ledger row atomically dalam transaksi yang sama. Coverage minimum: sales/payments/returns/refunds, inventory movements/adjustments/transfers, receivable documents/payments/allocations/reversals, accounting journals/lines/reversals, cash sessions, opname lifecycle, reference/master-data mutations yang memengaruhi snapshots, audit-visible approval/security events, dan attachment metadata evidence export. Ledger append-only; rollback tidak menghasilkan committed row; correction adalah row baru. `movement_ordinal` wajib untuk movement facts dan lebih besar dari ordinal highwater boundary.

## 7. Exact snapshot, cursor, dan export epoch

`exactStateEpoch=MAX(federation_mutation_ledger.sequence)` dalam satu SQLite read snapshot. Exact-leg provenance: `exactStateEpoch,snapshotOpenedAtUtc,snapshotDigestInput,boundaryManifestDigest,rowPartitionManifestDigest,baselineArtifactDigest,mutationHighwater,rowCount,rowsSha256`.

1. Semua exact reads untuk satu logical request dalam satu SQLite read transaction.
2. Multi-page cursor mengikat `(exactStateEpoch,boundaryManifestDigest,baselineArtifactDigest,queryDigest,lastKey)`. Page berikutnya revalidate; mismatch => `REPORT_SNAPSHOT_INCONSISTENT`, tidak mixed epoch.
3. Export besar harus hold satu read snapshot selama streaming atau copy rows ke temp workspace dalam satu transaction; strategi tercatat di export manifest.
4. `snapshotDigestInput` hash canonical atas boundary/baseline/partition digests, epoch, normalized query, actor scope version, report schema version.

## 8. API, provenance, permission, endpoint matrix

### 8.1 Response provenance v2

Envelope wajib:

```json
{
 "formatVersion":"federated-v2",
 "reportProvenance":{
  "schemaVersion":"report-provenance.v2",
  "classification":"ARCHIVE_ONLY|EXACT_ONLY|CROSSING",
  "boundary":{"T0econUtc":"...","B0":"YYYY-MM-DD","businessTimezone":"Asia/Jakarta","timezoneDatabaseVersion":"iana:<version>","boundaryManifestArtifactId":"sha256:<64>","boundaryManifestSha256":"<64>","rowPartitionManifestSha256":"<64>","baselineArtifactSha256":"<64>"},
  "legs":[{"leg":"archive","artifactKind":"projection","artifactId":"sha256:<64>","artifactSha256":"<64>","rowCount":"0","rowsSha256":"<64>","aggregateTotalsMinor":{},"querySha256":"<64>"},{"leg":"exact","artifactKind":"mutable-state-snapshot","exactStateEpoch":"12345","snapshotOpenedAtUtc":"...","snapshotDigestInput":"<64>","mutationHighwater":"12345","rowCount":"0","rowsSha256":"<64>","aggregateTotalsMinor":{},"querySha256":"<64>"}],
  "partitionCounts":[],
  "reconciliation":{"status":"passed|failed_closed","rowIdentityStatus":"exactly_once|failed","baseline":{"applied":true,"lineageClass":"MIGRATION_BASELINE_EFFECT|ORIGINAL_OPENING_ACTIVITY|none","artifactSha256":"<64>","equationVersion":"baseline-equation.v1","families":[]},"precedenceDedupeDigest":"<64>"}
 }
}
```

Detail rows membawa `servingOwner,originOwner,partitionClass,reasonCodes,canonicalIdentity,logicalFactIdentity,lineageParentIdentity`. `formatVersion:1`, immutable artifact metadata untuk exact leg, `sourceRowId` singular, dan Boolean `baselineApplied` tidak valid v2.

### 8.2 Endpoint matrix

| Family | Behavior wajib |
|---|---|
| journal list/detail | activity merge + inverse reversal lineage; keyset `(documentDate desc,postedAt desc,journalNo desc,journalId,canonicalIdentity)` |
| TB/IS | additive aggregate per leg lalu bigint merge; unbalanced source truth tidak dipaksa balance |
| GL/BS/cash position/cash flow | algebra state/running/point-in-time; dimensional grain lengkap |
| clearing aging | unresolved lot baseline + FIFO replay |
| inventory valuation | current+historical rational reconstruction final |
| kartu stok | ordinal reconstruction, transfer signed, keyset/export streaming |
| piutang aging/open/detail/export | state-set dedupe exact/live precedence, direct identity lookup, historical final reconstructible |
| opname variance/history | exact/live precedence + highwater reconstruction |
| audit export | retroactive archive chain + post-genesis exact chain, streaming |
| report export files | endpoint semantics sama + publish protocol section 9 |

`legacy-v1` hanya exact-only bila constraint proof ada. Crossing legacy => `REPORT_FEDERATED_FORMAT_REQUIRED`; invalid version => `REPORT_FORMAT_VERSION_UNSUPPORTED`; precision insufficiency => `REPORT_BOUNDARY_PRECISION_REQUIRED`.

### 8.3 Wire field inventory per report family

Scalar kinds mengikuti section 5: `moneyMinor`, `qtyScale6`, `instantUtc`, `dateOrdinal`, `decimalString`, `canonicalIdentity`, `provenance`. Setiap row response memakai nama/kind minimum berikut; endpoint boleh menambah field display non-semantic tetapi tidak boleh mengubah kind exact:

| Family | Row fields exact minimum |
|---|---|
| journal list/detail | `journalId`,`documentDate`,`postedAtUtc|null`,`journalNo`,`lineNo`,`accountId`,`debitMinor`,`creditMinor`,`reversalOf|null`,`correctionOf|null`, provenance |
| GL/TB/IS/BS/cash/clearing aggregates | account/lot dimension keys, `debitMinor`,`creditMinor`,`balanceMinor`,`openingMinor`,`closingMinor`,`remainingMinor` sesuai family, dimension strings/null exact, aggregate digest |
| inventory valuation | `itemId`,`locationId`,`qtyScaled`,`costNumeratorMinor`,`costedQtyScaled`,`valuationMinor`,`residual`, provenance |
| kartu stok | `canonicalMovementOrdinal`,`qtyDeltaScaled`,`runningQtyScaled`,`costDeltaMinor`,`businessDate`,`economicAtUtc`,`transferGroupKey|null`, provenance |
| piutang | `invoiceLogicalIdentity`,`customerId`,`documentDate`,`dueDate|null`,`status`,`originalAmountMinor`,`outstandingMinor`,`daysOverdue`, provenance |
| opname | `sessionId`,`lineNo`,`itemId`,`locationId`,`highwaterMovementOrdinal`,`countedQtyScaled`,`bookQtyScaled`,`varianceQtyScaled`,`varianceAmountMinor` dengan redaction object sesuai permission, provenance |
| audit | `eventSequence`,`eventId`,`occurredAtUtc`,`actorId|null`,`action`,`entityType`,`entityCanonicalIdentity`,`predecessorDigest|null`,`chainMode`,`redactionClass`, provenance |

`null` berarti unknown/not applicable yang sah; redaction tidak boleh memakai zero, empty string, hash surrogate, atau nilai palsu.

### 8.4 Permission/redaction matrix concrete

Authorization server-owned; actor location scope diterapkan sebelum totals/hash universe.

| Data | Actor sah | Actor tidak sah |
|---|---|---|
| rows/totals berlokasi | hanya rows lokasi sah; totals visible-universe | tidak ada total/digest lokasi lain sebagai surrogate |
| inventory cost/valuation/HPP | `inventory.cost.read` melihat cost exact | `cost_hidden`, bukan hash/cost surrogate |
| opname book qty/variance pre-review | permission/stage reviewer sah | non-reviewer melihat count/status tanpa book/variance |
| audit | `audit.read`/`audit.export` sesuai HEAD | payload sensitive field-level redacted sesuai `redactionClass` |
| attachment refs | evidence permission sah melihat content id/role | tidak ada blob bytes/private path |
| customer/piutang policy detail | permission domain sah | policy/internal memo redacted |
| journal | behavior whole-entry HEAD dipertahankan | line-level redaction hanya format version baru bila owner memutus |

Redacted provenance: `{redaction:"cost_hidden|location_scope|blind_opname|audit_payload|attachment_private",totalsUniverse:"visible_only"}`. Field scalar yang diredact memakai object exact `{redacted:true,reason:"cost_hidden|location_scope|blind_opname|audit_payload|attachment_private",value:null}`; cost aggregate yang memiliki kontribusi hidden dalam visible universe juga diredact sebagai aggregate, bukan diam-diam meninggalkan kontribusi atau memakai zero.

### 8.5 Error envelope machine-readable

Crossing/archive/exact failure memakai envelope v2:

```json
{
 "formatVersion":"federated-v2",
 "error":{
  "code":"REPORT_BOUNDARY_PRECISION_REQUIRED",
  "messageKey":"reports.federated.boundary_precision_required",
  "retryable":false,
  "classification":"CROSSING",
  "containmentRef":null,
  "artifactRef":null,
  "resolutionRef":null
 }
}
```

`code` stable machine enum minimum: `REPORT_BOUNDARY_PRECISION_REQUIRED`, `REPORT_SNAPSHOT_INCONSISTENT`, `REPORT_FEDERATED_FORMAT_REQUIRED`, `REPORT_FORMAT_VERSION_UNSUPPORTED`, `REPORT_EXPORT_ARTIFACT_INVALID`, `REPORT_AUDIT_CHAIN_INVALID`, `REPORT_NUMERIC_OVERFLOW`, `REPORT_PARTITION_MANIFEST_INVALID`, `REPORT_ORDINAL_MANIFEST_INVALID`, `REPORT_REFERENCE_SNAPSHOT_INVALID`, `REPORT_QUARANTINE_CONTAMINATED`, `REPORT_ARTIFACT_UNAVAILABLE`, `REPORT_PERMISSION_DENIED`. `messageKey` bukan substitute code; operator/user copy boleh localized. Error tidak membawa private path, secret, attachment bytes, atau hidden-cost surrogate.

## 9. Export publish authority atomic

Data file + sidecar dipublish melalui immutable generation directory + export registry compare-and-swap, bukan dua independent rename.

1. Satu SQLite transaction menginsert registry row `BUILDING` untuk `(exportJobId,canonicalQueryDigest)` sebelum side effect file. Duplicate active job => idempotent reuse hanya bila payload/digest intent sama, selain itu conflict.
2. Buat `exports/tmp/<exportJobId>/`; stream data dan sidecar; fsync file-file dan directory.
3. Rename satu kali `tmp/<job>` → `sealed/<job>` dalam volume sama; no-overwrite; fsync parent directories. Windows semantics wajib diuji end-to-end.
4. Satu SQLite transaction mengupdate registry `BUILDING→SEALED` dengan generation id, data digest, sidecar digest, exact epoch sentinel, boundary/baseline/partition/projection digest.
5. Satu compare-and-swap transaction mengupdate row yang sama `SEALED→PUBLISHED`. Registry row published adalah satu-satunya publish authority.
6. Download valid hanya bila registry published, generation immutable, sidecar resolve job/query/digest sama, dan data digest recompute match. Detached/replaced sidecar/data => `REPORT_EXPORT_ARTIFACT_INVALID`.
7. Failure sebelum publish commit bukan success. Orphan generation setelah rename tetapi sebelum sealed/publish commit boleh dibersihkan hanya setelah registry state absent/non-published terbukti. Setelah publish commit, retry idempotently return registry sama atau conflict bila query digest berbeda.

Sidecar canonical JSON logical minimum: `{schemaVersion:"report-export-sidecar.v2",exportJobId,generationId,canonicalQueryDigest,formatVersion:"federated-v2",dataFileName,dataSha256,rowCount,rowsSha256,createdUtcMicros,exactStateEpoch,boundaryManifestSha256,rowPartitionManifestSha256,baselineArtifactSha256,projectionArtifactSha256,reportProvenanceSha256,redactionUniverse:"visible_only"}`. Sidecar canonical bytes ikut digest registry; extension keys boleh ada hanya dalam `extensions` object versioned.

`export_registry` logical minimum:

```sql
CREATE TABLE export_registry(
 export_job_id TEXT NOT NULL PRIMARY KEY,
 canonical_query_digest TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN('BUILDING','SEALED','PUBLISHED','FAILED','EXPIRED')),
 generation_id TEXT NULL,
 data_sha256 TEXT NULL,
 sidecar_sha256 TEXT NULL,
 exact_state_epoch INTEGER NOT NULL CHECK(exact_state_epoch>=0),
 boundary_manifest_sha256 TEXT NOT NULL,
 baseline_artifact_sha256 TEXT NOT NULL,
 row_partition_manifest_sha256 TEXT NOT NULL,
 projection_artifact_sha256 TEXT NULL,
 row_count INTEGER NULL CHECK(row_count IS NULL OR row_count>=0),
 rows_sha256 TEXT NULL,
 created_at_utc_micros INTEGER NOT NULL,
 published_at_utc_micros INTEGER NULL,
 UNIQUE(canonical_query_digest,exact_state_epoch)
) STRICT;
```

`exact_state_epoch=0` adalah sentinel eksplisit untuk report yang tidak mempunyai exact leg; sequence valid exact selalu positive sehingga unique constraint tidak bergantung pada NULL semantics. Publish compare-and-swap hanya boleh transition `SEALED→PUBLISHED` untuk job/generation/digest yang sama; retry dengan job sama tetapi payload berbeda fail conflict. `PUBLISHED` terminal. `BUILDING/SEALED` hanya boleh menjadi `FAILED` oleh writer yang sama sebelum crash atau oleh recovery operator setelah writer-liveness/generation proof; `EXPIRED` hanya retention transition setelah publish, tidak pernah membuat partial build terlihat valid.

Crash matrix wajib: sebelum data complete, antara data fsync/sidecar write, antara sidecar fsync/rename, selama rename, setelah rename sebelum registry, selama registry transaction, setelah commit sebelum response, replacement/detachment, partial replication.

## 10. Audit chain migration/backfill/export

Legacy audit tidak punya event UUID/predecessor. Chain pre-genesis adalah retroactive attestation, bukan pretense chain asli:

1. Projection builder mengurutkan legacy rows menurut ordering registry versioned `(occurredAtUtcMicros,legacy integer id)` atau ordering authoritative table.
2. Derived identity deterministic `auditv1:` + SHA-256 canonical identity tuple + snapshot digest.
3. Chain formula exact adalah `eventDigest=SHA256("report-audit-event-v1"||canonicalEventBytes)` dan `chainDigest(n)=SHA256("report-audit-chain-v1"||chainDigest(n-1)||eventDigest(n))`. `canonicalEventBytes` adalah canonical report JSON section 5 atas seluruh semantic event fields `{sequence,eventId,occurredAtUtcMicros,actorId,deviceId,sessionId,locationId,action,entityType,entityKeySha256,payloadSha256,boundaryLineage,redactionClass,attachmentRefs}`; `predecessorDigest`, `chainDigest`, dan `rowDigest` berada di luar event digest. `predecessor_digest` berisi `chainDigest(n-1)`; genesis archive memakai 64 zero hex; `chain_mode=RETROACTIVE_BACKFILL`. Gap integer id tidak fatal karena predecessor explicit; unknown ordering fail.
4. `event_sequence`/`chain_sequence` adalah sequence dalam chain segment, bukan ordering global lintas segment. Crossing export memakai ordering `(chainSegment,sequence)` dengan archive segment `0` dan exact post-genesis segment `1`; penggabungan dibuktikan predecessor digest, bukan membandingkan integer lintas segment.
5. Terminal archive chain digest masuk boundary manifest/attestation. Exact chain row pertama memakai terminal archive chain digest sebagai predecessor dan menyertakan boundary manifest digest + baseline digest dalam `boundary_lineage_json`.
6. Post-genesis exact chain memakai `federation_audit_chain`; event id deterministic adalah `auditv2:` + SHA-256 canonical report JSON atas `{auditEventId,boundaryManifestSha256,exactGenesisDigest}`, mutation-ledger linkage exactly-one, predecessor/chain digest explicit, payload digest canonical. Rollback tidak menghasilkan event.
7. Selective-copy completeness diverifikasi count/digest archive universe vs copied/reference/archive-only complements. Redaction hanya emission, chain underlying tidak diubah.
8. Crossing audit export verify chain sebelum rows emitted; invalid/missing => `REPORT_AUDIT_CHAIN_INVALID`, tidak ada partial valid export.

## 11. Artifact availability, CAS, backup

1. Build/seal: streaming hash saat write, reread full bytes, verify manifest/count/digest.
2. Availability minimal dua copy independent. Write quorum availability dua copy verified. Satu copy => `DEGRADED` tetapi query boleh memakai copy verified dengan provenance degraded; nol copy => fail-closed. Repair full hash sebelum rejoin.
3. Startup/open cache: full content hash first open per artifact epoch. Query memakai open-file pinned/content-addressed. Replacement full verify sebelum activation; cache invalidation atomic.
4. Periodic verification maksimum 24 jam atau restart, mana lebih dulu. Export job verify artifact sebelum archive streaming.
5. Backup manifest v-next mengikat boundary manifest, exact DB snapshot, projection CAS refs, archive digest, baseline/partition manifests, replication status, verification depth. Backup byte-includes manifests kecil, reference CAS besar; restore drill membuktikan bytes tersedia atau deterministic rebuild.
6. Replication health state machine exact: `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE`; copy corrupt masuk `REPAIRING` hanya setelah quarantined, lalu full-hash verified sebelum kembali `AVAILABLE`.
7. Backup manifest schema logical minimum: `{schemaVersion:"backup-bridge-manifest.v1",backupId,createdUtc,environment,archiveArtifactRef,exactSnapshotRef,boundaryManifestRef,baselineArtifactRef,rowPartitionManifestRef,projectionArtifactRefs[],casReplicationStatus,verificationDepth:"FULL_BYTES",restoreOrderVersion,drillArtifactRef?,extensions?}`; semua ref content-addressed/digest-labelled.
8. Restore order: archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing.

## 12. Reference/master-data snapshots

Default canonical snapshot-on-fact untuk item SKU/name/unit, location, customer, bank/channel, account, opname unit, policy fields report. `reference_snapshots` valid-from/to dan `supersedes_snapshot_digest`; overlap/gap material fail validation. Current label hanya secondary `currentReference:true`. Name ordering memakai `report-reference-collation.v1` Unicode code point setelah NFC, bukan host default.

## 13. Quarantine containment dan recovery

`REJECT_QUARANTINED` upstream pass-through. Containment conservative:

1. economic timestamp malformed => temporal containment unbounded all dates;
2. dimension proven valid membatasi containment; dimension unknown/missing adalah wildcard;
3. report/export fail bila query intersects containment; economic rows mengontaminasi semua report family yang memakai table, pure evidence hanya evidence/entity terkait;
4. error machine-readable menyebut table, partition class, containment dimensions, remediation action, resolution id/digest bila ada.

State machine: `DETECTED → ACKNOWLEDGED → RESOLUTION_WRITTEN → PROJECTION_REBUILT → RESEALED → VERIFIED_AVAILABLE`. Resolution artifact memuat input row digest, corrected values/exclusion rationale, rebuild artifact ids, resolution digest, independent verification digest. Tidak ada partial-success badge hijau.
## 14. Kontrak per report family

Journal detail/list activity merge; reversal/correction lookup federated. TB/IS additive per account/dimension. GL opening/running/closing accounting algebra. BS/cash position/cash flow state replay dimensional. Clearing FIFO unresolved lots. Inventory current+historical final, cost permission redacted. Kartu stok range/timezone manifest, opening/running continuity, transfer correct. Piutang state-set dedupe, ancient open preserved, includePaid exact/live precedence + archive terminal, direct detail lookup. Opname exact/live precedence, archive evidence label, blind/cost redaction. Audit/export/backup sesuai section 9–11.

## 15. Index dan performance contract

Builder archive boleh linear offline satu kali; query online tidak linear seluruh 10 tahun bila index/checkpoint memungkinkan. Router memory O(page+aggregate state); export streaming; builder memory O(batch), disk linear. Index minimum:

```sql
CREATE INDEX idx_fin_lines_keyset ON financial_line_facts(document_date_ordinal DESC,posted_at_utc_micros DESC,journal_no DESC,journal_id,line_no);
CREATE INDEX idx_fin_lines_account ON financial_line_facts(account_id,document_date_ordinal,posted_at_utc_micros,journal_no,line_no);
CREATE INDEX idx_fin_lines_reversal ON financial_line_facts(reversal_of_logical_identity);
CREATE INDEX idx_fin_lines_dimensions ON financial_line_facts(location_id,payment_channel_code,bank_id,cash_session_id,document_date_ordinal);
CREATE INDEX idx_movement_stock ON movement_location_deltas(item_id,location_id,canonical_movement_ordinal);
CREATE INDEX idx_movement_business ON movement_facts(business_date_ordinal,canonical_movement_ordinal);
CREATE INDEX idx_movement_transfer ON movement_facts(transfer_group_key);
CREATE INDEX idx_receivable_due ON receivable_document_facts(due_date_ordinal,invoice_logical_identity);
CREATE INDEX idx_receivable_customer ON receivable_document_facts(customer_id,status,due_date_ordinal);
CREATE INDEX idx_receivable_alloc_invoice ON receivable_allocation_facts(invoice_logical_identity,received_at_utc_micros);
CREATE INDEX idx_opname_line ON opname_line_facts(session_id,line_no);
CREATE INDEX idx_opname_item ON opname_line_facts(item_id,location_id,highwater_movement_ordinal);
CREATE INDEX idx_audit_time ON audit_event_facts(occurred_at_utc_micros,event_sequence);
CREATE INDEX idx_audit_actor ON audit_event_facts(actor_id,occurred_at_utc_micros);
CREATE INDEX idx_audit_entity ON audit_event_facts(entity_type,entity_key_sha256,event_sequence);
CREATE INDEX idx_partition_class ON partition_rows(table_name,partition_class,key_sha256);
```

Evidence wajib EXPLAIN per family, rows examined, temp B-tree/sort, memory, bytes, cold/warm latency, builder wall time/peak memory/batch/disk. Exact DB index baru hanya setelah EXPLAIN regression. Tidak ada `.all()` tak terbatas/full-result materialization untuk facts besar.

## 16. Oracle executable dan fixture matrix

Oracle independent `oracle_full_history(Q)` membandingkan nilai exact, ordering, totals, running state, status, row identity set, provenance expected, canonical digests, dan error class. Fixture canonical default: `T0econUtc=2026-12-18T17:00:00Z`, `B0=2026-12-19`, `Asia/Jakarta`.

| ID | Input/fixture minimum | Expected exact |
|---|---|---|
| FB-T01 | purchase archive +10 sebelum `T0econUtc`; exact-owned backdated sale -4 sebelum `T0econUtc` yang diposting post-cutover; valid post-cutoff sale -2 | final qty `4`; no double-count/gap; provenance `EXACT_NEW` |
| FB-T02 | archive-owned postdated copied row | class/reason upstream exact; effect once; copy lineage visible |
| FB-T03 | one fact per family `economicAt==T0econUtc` | exact candidate; excluded baseline; counts reconcile |
| FB-T04 | instants around `16:59:59Z/17:00:00Z`, equivalent offsets, date-only `2026-12-19` | canonical instant/date ordinal exact; host timezone independent |
| FB-T05 | negative/depleted/residual/large near-int64 inventory | rational conservation; no float; overflow `REPORT_NUMERIC_OVERFLOW` |
| FB-T06 | crossing export canonical | bytes/sidecar/hash/registry match; detached/replaced sidecar fail; no partial publish |
| FB-T07 | concurrent exact commit between pages/during export | cursor epoch error or held snapshot; no mixed rows |
| FB-T08 | opname active freeze→posted exact, archive posted, new exact | exact precedence; highwater ordinal book qty correct |
| FB-T09 | audit pre/post genesis plus tampered predecessor | valid positive chain; tamper `REPORT_AUDIT_CHAIN_INVALID` |
| FB-T10 | company-wide/location/cost-hidden/blind-opname actors | matrix 8.4 exact; totals visible universe only |
| FB-T11 | artifact corruption/replacement/cache TOCTOU | fail before rows; pinned snapshot stable; replacement verified |
| FB-T12 | malformed timestamp economic vs pure evidence | unbounded vs evidence-only containment; resolution digest valid |
| FB-T13 | original opening + migration baseline | distinct lineage; no suppression/double-count |
| FB-T14 | transfer pair cross-location/company | one group signed correctly; deterministic tie order |
| FB-T15 | correction/reversal exact→archive and archive→exact/collision | parent resolution exact; collision fail/quarantine |
| FB-T16 | malformed/missing timezone/mixed grammar/impossible year | `UNRESOLVED_MALFORMED_TIME`; containment fail exact |
| FB-T17 | manipulated upstream partition count/class | count/digest complement mismatch fail |
| FB-T18 | ordinal gap/reuse/collision | builder/runtime fail; first exact ordinal highwater+1 |
| FB-T19 | reference rename before/after boundary correction chain | snapshot-on-fact historical; valid-time no overlap |
| FB-T20 | canonical vectors section 5 + undefined/nonfinite rejection | byte/digest exact; invalid inputs rejected |
| FB-T21 | CAS replica missing/corrupt/restore rebuild | degraded/fail/repair states exact; restore order proof valid |
| FB-T22 | document number collision archive/exact | validation fail or namespace continuity proof present |
| FB-T23 | clearing archive debit lot consumed exact credit | FIFO state equals oracle; no cross-dimension netting |
| FB-T24 | piutang ancient open >2y, paid archive, reversal exact | includePaid dedupe exact; aging/historical reconstruction correct |

Setiap fixture mendefinisikan input rows canonical, expected identity set, totals/state, provenance class, digest expected atau oracle-recomputed digest, dan error code negative. Digest literal golden vectors wajib dikomit implementation setelah fixture generator frozen; “test passes” bukan oracle.

## 17. Implementation slices aman

Serial TDD satu writing context: contract types/parser/identity/partition/mutation schema → independent oracle+fixtures FB-T01..FB-T24 → archive projection streaming typed tables → verification boundary/copy/baseline/CAS → router classifier/epoch/keyset/provenance → accounting → inventory/stock/opname → piutang → clearing/cash → export publish → audit chain → permission/UI → performance evidence/scale rehearsal.

## 18. Out of scope

Tidak membuka freeze implementation/production GO; tidak mengubah production code; tidak memutuskan upstream owner gates inventory cost, returnable sale, active opname, cash session, fraud coverage, clearing tail; tidak menggantikan WS-01/02/03a–d/04/05; tidak merancang backup encryption/key custody; tidak menjadikan 14 hari cutoff bukti safety.

## 19. Acceptance design gate R3

Implementation planning boleh dibuka hanya bila:

1. temporal lexicon `T0econUtc/H_T/E0` sinkron upstream tanpa comparison lintas type;
2. partition vocabulary upstream pass-through plus `EXACT_NEW`; identity/lineage/ordinal ownership exact;
3. state algebra non-additive, knowledge semantics, baseline `E0:=T0econUtc` executable;
4. DDL/wire/canonical hash/mutation ledger/export/audit tidak opaque;
5. permission/redaction, quarantine containment, backup/CAS, reference snapshots concrete;
6. oracle FB-T01..FB-T24 executable;
7. owner ratification dan upstream companion artifacts dalam amendment R3 tersedia.

Sampai gate owner/upstream itu terpenuhi verdict tetap **NO-GO implementation**, tetapi tidak ada ambiguity desain yang boleh diisi implementer.
