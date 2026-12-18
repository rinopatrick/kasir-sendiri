# Desain WS-03b/c: canonical signed boundary manifest dan opening baselines

Tanggal: 2026-12  
Lane: `plan-archive-cutoff-boundary`  
Status: **design-only amended v1.2/cross-design reconciled; authoritative integration contract; belum implementation**

Dokumen ini merinci WS-03b/c dari `docs/ops/pre-migration-program-r2-2026-12.md`. Ia mengikat desain induk `docs/ops/archive-cutoff-migration-design-2026-12.md`, hardening R21 `docs/ops/cutoff-security-hardening-2026-12.md`, EM6 streaming `docs/ops/em6-streaming-redesign-2026-12.md`, copy-forward WS-03d `docs/ops/copy-forward-engine-design-2026-12.md`, dan federated bridge WS-03e `docs/ops/federated-reporting-bridge-design-2026-12.md`. Amendemen v1.1 menutup review adversarial `docs/reviews/archive-boundary-design-adversarial-2026-12.md` dan audit closure `docs/ops/cross-cutoff-domain-closure-2026-12.md`; amendemen v1.2/§0A menyelaraskan dokumen ini ke `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`. Owner belum membuka freeze implementation; dokumen ini tidak mengubah `src/`, tidak mengubah desain WS-03d/e, dan tidak membuka production GO.

## 0A. Amendemen rekonsiliasi lintas-desain 2026-12

Subsection ini normatif dan menang atas prose v1.1 yang lebih longgar. Tujuannya menghilangkan divergence lintas WS-02/WS-03b/c/d/e tanpa membuka implementation freeze.

1. **Temporal canon.** `E0` adalah satu-satunya simbol authoritative untuk economic/business-effect cutoff instant UTC. Dalam dokumen ini, spelling lama `T0`/`T0Utc` adalah alias historis exact untuk `E0` dan tidak boleh dipakai pada artifact, field, kode, atau prose baru; pembaca harus men-substitusi `E0`. Field federated-v2 `T0econUtc` adalah wire/provenance alias yang juga byte-equal terhadap nilai `E0`; ia bukan cutoff kedua. `B0` adalah business-date ordinal pada `businessTimezone` production `Asia/Jakarta` yang memuat `E0`. Exact-at-`E0` inclusive berada di sisi exact/copy-forward dan tidak masuk baseline effect.
2. **Boundary fisik bukan scalar.** `H_T` adalah typed ingestion/membership boundary per table pada frozen snapshot `S_final`; `H` adalah koleksi/vector `{H_T}`. `P0_T` adalah typed baseline-input boundary per table pada input yang benar-benar menurunkan baseline; `P0` adalah koleksi `{P0_T}`. `H.utc` hanya timestamp observasi freeze dan tidak pernah dibandingkan dengan business/effect time. Highwater domain seperti opname `H0`, movement ordinal highwater, atau fraud checkpoint bukan freeze boundary `H`.
3. **Baseline artifact canonical.** Artifact baseline yang diproduksi WS-03c bernama schema `copyforward-baseline-artifact.v1`. Spelling `baseline-artifact.v1` di dokumen lain adalah shorthand historis saja, bukan schema reader yang sah. Artifact wajib memuat `economicCutoffE0`, timezone/compiler evidence, `baselineInputBoundaryP0`, membership oracle refs, effect algebra ref, per-grain input/output/count/digest refs, exception rows, source boundary refs, equation version, dan movement ordinal highwater reference.
4. **Output oracle wajib.** WS-03c juga memproduksi pair content-addressed `copyforward-baseline-membership-oracle-manifest.v1` dan `copyforward-baseline-membership-oracle-rows.v1.jsonl`, serta ordering proof inventory movement yang menjadi input bagi manifest ordinal final WS-03d. Artifact production-shaped copy-forward tanpa pair oracle atau proof ini fail-closed.
5. **Production bridge evidence dipisah.** Pre-signing gate memakai **bridge readiness evidence** dari rehearsal production-shaped yang membuktikan projection/router/report-family implementation valid terhadap artifact contract. Evidence ini tidak perlu terikat pada production frozen snapshot yang belum ada. Setelah copy-forward/EM6 produksi, **bridge production evidence** yang terikat pada production snapshot/copy/partition/projection wajib sebelum operational cutover dan masuk closure attestation. Meminta production evidence sebagai input pre-cutover signed manifest adalah circular dan bukan interpretasi sah.
6. **Satu registry.** `archive-cutoff-partition-closure-registry.v1` tetap satu-satunya semantic authority closure/partition. `copyforward-selection-matrix.v1` adalah executable derived binding WS-03d terhadap registry/schema/snapshot, bukan authority semantik kedua. Hash/version mismatch registry pada boundary/copy/projection fail-closed.

## 0. Keputusan desain amended

1. Archive-cutoff memakai satu frozen snapshot `S`, satu canonical partition/closure registry v1, satu canonical partition function v1, satu pre-cutover boundary manifest v1 yang disigning Ed25519, satu post-cutover closure attestation v1, dan opening baselines genesis yang fully-evidenced.
2. `E0` adalah timestamp UTC inclusive-exact hasil timezone/cutoff compiler v1. Row dengan canonical business/effect time tepat `E0` masuk exact/copy-forward, bukan archive-only/baseline effect.
3. Untuk production, cutoff policy harus compile ke local midnight dalam `businessTimezone`; dengan demikian date-only business fields pada/after boundary date `B0` tidak ambiguous. Explicit non-midnight UTC hanya boleh untuk fixture/rehearsal kecuali owner menandatangani amendment temporal tambahan.
4. Baseline adalah genesis state/proof, bukan activity row dan bukan transaksi historis palsu. Row fact yang physically copied tetapi berpartition `BASELINE_EFFECT` atau `REFERENCE_COPY` tidak boleh dihitung ulang sebagai activity.
5. Manifest tidak berisi klaim boolean semantik. Semua klaim harus berupa measurement, equation, count, digest, artifact identity, approval/witness id, policy artifact content id, atau owner decision reference yang dapat direcompute verifier.
6. Signing adalah seal setelah validation pass. Signature tidak menggantikan semantic recomputation.
7. Pre-cutover manifest tidak boleh men-sign hash yang secara temporal belum ada. Exact genesis, EM6/EM7 conversion evidence, dan first post-cutover event dimasukkan ke post-cutover closure attestation.
8. Production default cutoff awal tetap 14 hari kalender **sebagai hot activity seed**; state/lineage closure tanpa batas umur tetap wajib. Dokumen ini tidak memilih tanggal produksi dan tidak mengubah owner decision.
9. Production crossing reports adalah correctness gate. Untuk `environment=production`, federated projection/bridge evidence wajib; tidak ada production boundary signing yang valid tanpa evidence itu atau owner amendment tertulis yang secara eksplisit menerima outage reporting lintas boundary. Default program tetap tidak menerima outage itu.
10. Semua open state tidak dibatasi umur: open/partial receivables, refundable/returnable windows yang masih sah menurut policy owner, open cash sessions, active opname sessions, unsettled clearing lots, unverified refund claims, dan unresolved fraud findings.

## 1. Versioning exact

Gunakan label eksplisit, jangan version implisit. Karena draft v1 belum pernah menjadi artifact implementation/signature production, amendemen ini mengganti draft design v1 tanpa migration artifact. Jika ada artifact eksperimental yang memakai draft v1, artifact itu invalid untuk production dan harus quarantine.

- manifest schema: `kasir-sendiri.archive-cutoff-boundary-manifest.v1`
- post-cutover closure attestation schema: `kasir-sendiri.archive-cutover-closure-attestation.v1`
- canonical JSON manifest: `kasir-sendiri-canonical-json-sha256-v1`, mewarisi aturan byte EM6: key sort UTF-16, `undefined` dihilangkan, array order stabil, bigint decimal string, finite shortest-round-trip number, JSON string escaping exact, tanpa trailing newline.
- canonicalization suite: `archive-cutoff-canonicalization-suite-v1`
- partition/closure registry: `archive-cutoff-partition-closure-registry.v1`
- partition function: `archive-cutoff-partition-v1`
- typed boundary union: `archive-cutoff-typed-boundary-v1`
- timezone/cutoff compiler: `archive-cutoff-timezone-compiler-v1`
- baseline inventory algorithm: `archive-opening-inventory-moving-average-v1`
- baseline accounting algorithm: `archive-opening-accounting-lots-v1`
- baseline open-state algorithm: `archive-opening-open-state-v1`
- archive row digest: `archive-cutoff-row-digest-v1`
- boundary key/membership digest: `archive-cutoff-boundary-key-digest-v1`
- baseline row/aggregate digest: `archive-cutoff-baseline-digest-v1`
- key/idempotency closure registry: `archive-cutoff-key-idempotency-registry.v1`
- closure tail measurement artifact: `archive-cutoff-tail-measurement.v1`
- fraud closure registry: `archive-cutoff-fraud-closure-registry.v1`
- trust bundle: `archive-cutoff-trust-bundle.v1`
- rollback/incarnation protocol: `archive-cutoff-incarnation-v1`
- schema descriptor: `archive-cutoff-schema-descriptor-v1`
- boundary hash chain: `kasir-sendiri/archive-cutoff-boundary-chain/v1`
- artifact content id format: `sha256:<64 lowercase hex>`
- signature payload pre-cutover: `kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1`
- signature payload post-cutover: `kasir-sendiri/archive-cutover-closure-attestation-signature/v1`

Perubahan byte canonical, ordering, classifier, registry shape, baseline equation, field critical, domain separation, signature payload, chain formula, temporal semantics, cost semantics, atau artifact role critical adalah version baru. Field additive non-critical hanya boleh melalui `extensions` namespaced sesuai section 16 dan tidak boleh memengaruhi validasi production.

## 2. Canonicalization suite v1

Canonicalization adalah satu suite versioned, bukan interpretasi per implementer. Suite wajib punya golden vector artifact role `canonicalization-golden-vectors` yang pass pada generator dan independent verifier.

### 2.1 Manifest JSON

Manifest, attestation, registry, trust bundle, policy artifacts, dan small evidence JSON memakai `kasir-sendiri-canonical-json-sha256-v1`:

1. object key disortir UTF-16 code unit;
2. `undefined` dihilangkan; absent berbeda dari `null`;
3. array order signifikan dan stabil;
4. bigint ditulis decimal string canonical tanpa leading zero, kecuali nol adalah `"0"`;
5. number finite shortest-round-trip; non-finite number fail-closed;
6. string escaping JSON exact; Unicode tidak dinormalisasi;
7. duplicate key pada input parser fail-closed;
8. tidak ada trailing newline pada byte canonical;
9. budget object kecil mengikuti boundary artifact masing-masing; artifact besar tidak boleh dimaterialisasi hanya untuk digest dan harus memakai streaming writer yang byte-parity.

### 2.2 SQLite typed value encoding

Digest row/key memakai typed binary encoding berikut. Ini bukan JSON encoding dan tidak boleh dicampur dengan semantic snapshot EM6.

```text
NULL     = 0x00
INTEGER  = 0x01 || int64 big-endian two's complement
REAL     = 0x02 || IEEE-754 binary64 big-endian canonical bits
TEXT     = 0x03 || u32be(byteLengthUtf8) || utf8 bytes tanpa normalization
BLOB     = 0x04 || u32be(byteLength) || raw bytes
```

Aturan wajib:

1. REAL `NaN`, `+Infinity`, dan `-Infinity` selalu fail-closed. Negative zero default fail-closed; ia hanya boleh canonical ke positive zero bila schema/domain registry eksplisit menyatakan numeric equivalence untuk column itu dan evidence normalization dicatat.
2. INTEGER SQLite valid hanya signed int64. BigInt di luar range fail-closed.
3. TEXT memakai UTF-8 bytes exact; tidak ada NFC/NFKC/case folding untuk digest. Collation SQL seperti `NOCASE` tidak mengubah byte identity, tetapi registry harus menyimpan collation dan verifier harus memeriksa uniqueness logical terpisah.
4. Boolean tidak diasumsikan; ia mengikuti storage class SQLite yang nyata.
5. Unknown type, unsupported generated value, atau perbedaan storage class antara source dan target untuk column critical adalah mismatch.

Helper length-prefix:

```text
u32be(n) = unsigned 32-bit big-endian(n)
u64be(n) = unsigned 64-bit big-endian(n)
lp32(x) = u32be(byteLength(x)) || x
text32(s) = lp32(utf8(s))
```

### 2.3 Row digest

Registry menentukan ordered column list per table berdasarkan schema descriptor. Untuk table `T` dengan columns `c1..cn` pada ordinal canonical registry:

```text
rowPreimage =
  "kasir-sendiri/archive-cutoff-row-digest/v1\0"
  || text32(T)
  || u32be(n)
  || concat(text32(columnName) || typedValueEncoding(columnValue))
rowDigest = sha256(rowPreimage)
```

Column list tidak boleh diambil ad hoc dari `PRAGMA table_info` tanpa registry/schema descriptor binding. Generated columns, hidden rowid aliases, dan polymorphic object id harus dinyatakan eksplisit di registry.

### 2.4 Key tuple encoding dan ordering

Canonical key tuple:

```text
tupleKeyPreimage = u32be(arity) || concat(typedValueEncoding(component))
tupleKeyBytes    = tupleKeyPreimage
```

Ordering canonical untuk membership digest adalah lexicographic ascending atas `tupleKeyBytes`. Ordering ini independent dari collation SQL dan host locale. Untuk table dengan effective uniqueness `NOCASE` atau composite key, registry menyimpan `logicalUniquenessRule`; verifier menolak duplicate logical key walau byte digest unik.

### 2.5 Digest chain

Setiap digest chain memakai domain separation dan fixed-width digest. Presence optional tidak boleh ambiguous:

```text
absentDigest  = 0x00
presentDigest = 0x01 || raw32(digest)
```

Untuk sequence `d1..dn`:

```text
chain0 = sha256(text32(domainLabel) || u32be(0))
chainN = sha256(chain(N-1) || u64be(N) || presentDigest(dN))
```

`raw32` adalah 32 byte binary, bukan hex. Hex hanya representasi penyimpanan/tampilan. Semua literal quoted dalam formula binary adalah byte ASCII/UTF-8 exact seperti tertulis. Bila formula menyebut nama field digest atau content id, yang dimasukkan adalah 32 byte digest hasil decode, bukan string hex/prefix ASCII. Domain label panjangnya diprefiks memakai `text32` bila disusun dalam binary image baru.

### 2.6 Ordered set, baseline, dan partition digests

Leaf helper generic untuk payload binary:

```text
leafDigest(domainLabel,payloadBytes) =
  sha256(text32(domainLabel) || lp32(payloadBytes))
```

Boundary key/row universe memakai formula berikut:

```text
boundaryKeyLeaf(T,keyBytes) =
  leafDigest("archive-cutoff-boundary-key-leaf/v1", text32(T) || lp32(keyBytes))
boundaryKeySetDigest(T) =
  orderedDigestChain("archive-cutoff-boundary-keys/v1", keyLeavesInCanonicalOrder)
boundaryRowSetDigest(T) =
  orderedDigestChain("archive-cutoff-boundary-rows/v1", rowDigestsInSameCanonicalKeyOrder)
```

`orderedDigestChain` adalah chain section 2.5 atas sequence leaf digest yang sudah diurutkan canonical. Empty set valid dan menghasilkan `chain0`; ia berbeda dari absent karena presence artifact/field tetap explicit. Dalam typed boundary union, `keyDigest`/`membershipDigest`/`keyMembershipDigest` adalah `boundaryKeySetDigest`; `rowDigest`/`fullRowDigest` adalah `boundaryRowSetDigest`. `reconcileDigest` untuk mutable full refresh adalah:

```text
reconcileDigest =
  sha256(text32("archive-cutoff-boundary-reconcile/v1")
         || text32(table)
         || u64be(rowCount)
         || raw32(keyMembershipDigest)
         || raw32(fullRowDigest))
```

Baseline row hash memakai domain terpisah, bukan archive row digest:

```text
baselineRowPreimage =
  "archive-cutoff-baseline-digest/v1\0"
  || text32(logicalBaselineTable)
  || u32be(columnCount)
  || concat(text32(columnName) || typedValueEncoding(columnValue))
baselineRowHash = sha256(baselineRowPreimage)
baselineOutputDigest =
  orderedDigestChain("archive-cutoff-baseline-rows/v1", baselineRowHashes)
```

Ordering baseline adalah ascending canonical `tupleKeyBytes` atas identifying fields yang disebut schema masing-masing: inventory company `(itemId)`, inventory location `(itemId,locationId)`, GL dimension vector lengkap, clearing `(locationId,paymentChannelCode,bankId,lotSequenceCanonical)`, receivable `(receivableId)`, cash `(cashSessionId)`, opname `(sessionId,lineId)`. Nullable dimension memakai typed NULL, bukan omission.

Partition row evidence leaf:

```text
partitionRowLeaf =
  sha256(text32("archive-cutoff-partition-row/v1")
         || text32(table)
         || lp32(canonicalRowKeyBytes)
         || text32(partitionClass)
         || raw32(rowDigest))
```

Aggregate digest per `(table,partitionClass)` adalah ordered digest chain atas leaves canonical-key order. Conservation equations adalah canonical JSON artifact terpisah yang di-content-address; manifest tidak menyisipkan equation besar sebagai klaim informal.

### 2.7 Artifact-class labels

Artifact class berikut harus menyimpan label algorithm, bukan hanya digest hex:

| Artifact class | Label wajib |
|---|---|
| manifest/attestation JSON | `kasir-sendiri-canonical-json-sha256-v1` |
| SQLite source row/target row | `archive-cutoff-row-digest-v1` |
| boundary key/membership | `archive-cutoff-boundary-key-digest-v1` |
| baseline rows/aggregates | `archive-cutoff-baseline-digest-v1` |
| boundary chain binary input | `kasir-sendiri/archive-cutoff-boundary-chain/v1` |
| semantic snapshot legacy | label formatVersion artifact sumber, tidak direinterpretasi |
| EM6 row evidence | `em6-legacy-canonical-json-sha256-v1` plus metadata streaming EM6 |

Golden vectors minimum: `NULL` vs absent, integer `0/-1/2^63-1/-2^63`, bigint decimal string, REAL legacy integer-valued dan fractional, TEXT Unicode unnormalized, TEXT case variants pada `NOCASE`, BLOB kosong/non-empty, composite key dengan null component, key ordering anti-correlation dengan SQL collation, duplicate JSON key rejection, optional digest absent/present, dan trailing newline rejection.

## 3. Typed boundary union v1 dan frozen snapshot `S`

### 3.1 Typed boundary union

Untuk setiap table `T`, universe authoritative adalah seluruh rows `U_T(S)` pada final frozen snapshot `S`. Descriptor typed adalah proof atas universe itu, bukan selector hot-window. `countInUniverse`/`rowCount` adalah jumlah seluruh rows table pada `S`; digest keys/rows dihitung atas seluruh rows dalam canonical key ordering. Untuk `INTEGER_HIGHWATER`, highwater adalah maximum integer key pada `S` dan digest tetap mencakup semua keys `<=highwater`; hole integer tidak diasumsikan tidak ada. Untuk membership/tuple/full-refresh, digest mencakup seluruh key/row universe secara langsung. Dengan definisi ini concurrent insert/update/delete setelah capture akan menghasilkan count/digest/highwater/file mismatch pada freeze reconciliation.

Setiap table wajib memiliki tepat satu boundary descriptor typed:

```text
INTEGER_HIGHWATER_V1 {
  table, keyColumn, highwaterInteger: decimal string int64,
  countInUniverse, keyDigest, rowDigest,
  monotonicEvidenceRef, ordering="canonical-key-v1"
}

MEMBERSHIP_DIGEST_V1 {
  table, keyColumns[], countInUniverse,
  membershipDigest, rowDigest,
  ordering="canonical-key-v1",
  logicalUniquenessRule
}

TUPLE_MEMBERSHIP_DIGEST_V1 {
  table, keyColumns[] arity>=2, countInUniverse,
  membershipDigest, rowDigest,
  ordering="canonical-key-v1",
  nullComponentRule, logicalUniquenessRule
}

MUTABLE_FULL_REFRESH_V1 {
  table, keyColumns[], rowCount,
  fullRowDigest, keyMembershipDigest,
  reconcileDigest, ordering="canonical-key-v1"
}
```

Ketentuan:

1. `INTEGER_HIGHWATER` hanya boleh untuk table yang registry nyatakan append-only integer-key berdasarkan schema/trigger/domain invariants. `keyDigest` tetap wajib agar verifier tidak hanya percaya `MAX(id)`.
2. TEXT primary keys tidak pernah dianggap monotonic walau terlihat time-ordered; mereka memakai `MEMBERSHIP_DIGEST`.
3. Composite primary/unique keys memakai `TUPLE_MEMBERSHIP_DIGEST`.
4. Mutable master/current-state memakai `MUTABLE_FULL_REFRESH`; final freeze adalah full reconcile, bukan delta-only.
5. Tidak ada hidden rowid sebagai logical identity kecuali registry menyatakannya eksplisit dan schema descriptor membuktikan tanpa integer primary key stabil.
6. Boundary union harus mencakup seluruh rows archive final. Rows yang tidak tercakup descriptor adalah `UNDECLARED_ARCHIVE_ROW` dan membuat freeze reconciliation fail, bukan exception optional.

### 3.2 Frozen snapshot descriptor `S`

`S` adalah input tunggal untuk partition oracle, baseline derivation, freeze reconciliation, dan manifest builder:

```text
snapshotId, installationId, environment, databaseInstanceId
E0Utc, B0, businessTimezone, timezoneDatabaseVersion, cutoffCompiler
freezeStartedUtc, freezeCompletedUtc, freezeActor, fencingProofRef
schemaDescriptorRef, appVersion, gitCommit
selectionVersion, conversionVersion, reportVersion, baselineAlgorithmVersions
partitionRegistryRef, canonicalizationSuiteRef
perTableBoundaries[] typed sesuai section 3.1
semanticSnapshot { checksum, algorithmLabel, artifactRef }
fraudPaymentInput { digest, algorithmLabel, artifactRef }
archiveByteDigest, archiveSizeBytes, schema/app identity
```

Low/pre-copy boundary hanya diagnostic staging. Final typed boundary pada `S` adalah satu-satunya authoritative closeout input. Snapshot mismatch, database instance mismatch, registry mismatch, atau boundary kind unknown di mana pun fail-closed.

## 4. Timezone/cutoff compiler v1

### 4.1 Input/output compiler

Compiler adalah deterministic pure function:

```text
input:
  cutoffPolicy =
    LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE { days=14 }
    | EXPLICIT_UTC { utc, allowedEnvironments[] }
  businessTimezone = "Asia/Jakarta" production default
  timezoneDatabaseVersion
  freezePlannedInstantUtc
  ownerDecisionRef

output:
  E0Utc
  B0                         -- business date berisi E0Utc
  localMidnightOffsetMinutes
  compilationDigest
  compatibilityNotes[]
  temporalRuleBindingsDigest
```

Untuk production, satu-satunya mode default adalah `LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE`. Compiler mengambil business date freeze planned di timezone IANA, mundur `days` calendar days dari tanggal itu, lalu mengambil local midnight pada tanggal hasil mundur sebagai awal business date cutoff dan mengonversinya ke UTC. Dengan demikian hot window mencakup `days` tanggal kalender penuh plus bagian freeze date setelah midnight; instant exact tetap disimpan sebagai `E0Utc`. Contoh invariant bentuk: bila local midnight pada `B0` adalah `2026-12-01T00:00:00+07:00`, maka `E0Utc=2026-11-30T17:00:00Z` dan `B0=2026-12-01`. Angka contoh ini bukan tanggal production.

`EXPLICIT_UTC` hanya boleh untuk fixture/rehearsal dan harus menyatakan environment yang diizinkan. Production dengan explicit non-midnight harus reject kecuali owner temporal amendment baru menetapkan bagaimana date-only facts pada `B0` dipartisi.

Compiler tidak boleh memakai host timezone, host locale, floating arithmetic, atau parsing implementasi-dependent. Semua golden vectors Asia/Jakarta harus pass, termasuk exact midnight, UTC previous day, exact-`E0`, one second before/after, malformed date, date-only boundary, dan host timezone non-Jakarta.

### 4.2 Temporal precedence per entity

Registry menyimpan temporal contract per table. Binding minimum yang authoritative:

| Domain/table | Business/effect time | Ingestion/identity time | Semantics wajib |
|---|---|---|---|
| `sale_documents` | `created_at` instant UTC | membership `ref_id` | exact-`E0` inclusive hot |
| `movements` | `created_at` instant UTC | integer `id` boundary bila registry append-only | backdated business effect tetap baseline-effect bila `<E0` |
| `sales_return_documents` | `created_at` instant UTC | membership id | closure atomic original sale/movement/payment |
| `receivable_documents` | `document_date` business date | ingestion/row membership; `created_at` diagnostic | date-only exact karena production `E0` local midnight |
| `receivable_payment_documents` | `received_at` business instant/date sesuai schema canonical | `created_at` ingestion | backdated `received_at<E0` adalah baseline-effect walau dibuat setelah `E0` |
| journal entries | `document_date` business date | `posted_at` ingestion | reversal/correction closure recursive; `document_date=B0` post-cutoff hanya valid karena midnight invariant |
| settlement evidence | `settled_at` business instant | `created_at`/journal ingestion | clearing lot aging memakai journal line date/FIFO, bukan net total |
| cash sessions | interval `opened_at`/`closed_at` | session id | bukan point classifier; atomic closure group menentukan partition |
| opname sessions | interval `created_at`/`posted_at`/`counted_at` plus `initial_movement_highwater_id` | session id/highwater | active straddler mengikuti owner gate opname |
| approvals/audit | `occurred_at`/`created_at` sesuai schema | membership/integer boundary | lineage object polymorphic, bukan hanya date window |

Malformed, impossible, missing/null critical, atau future/postdated di luar policy masuk `REJECT_QUARANTINED` atau exception critical sesuai registry; tidak boleh silent-correct. Date-only valid hanya karena production compiler memakai local midnight. Interval state tidak boleh dipartisi hanya dari `opened_at` atau `closed_at`.

## 5. Canonical partition/closure registry v1

### 5.1 Authority dan ownership

`archive-cutoff-partition-closure-registry.v1` adalah satu artifact machine-checkable authoritative yang dipakai WS-03b/c, WS-03d, dan WS-03e. Registry menyelesaikan circular ownership sebagai berikut:

1. WS-03b/c memiliki canonical partition oracle dan proof exactly-once.
2. WS-03d memiliki copy planner/executor yang mengkonsumsi output oracle; ia tidak mendefinisikan ulang semantic closure.
3. WS-03e memiliki reporting visibility/federation yang mengkonsumsi partition class dan canonical identity; ia tidak mengubah migration partition.
4. Registry di-hash ke boundary manifest, `_cf_session`, projection manifest, dan closure attestation. Perbedaan version/content id fail-closed di semua lane.

Registry adalah data artifact versioned, tetapi perubahan registry adalah schema/semantics change dan memerlukan owner/architecture amendment bila mengubah classification production.

### 5.2 Schema logical per table

Setiap entry table wajib memuat:

```text
table
copyClass                    -- FULL_REFERENCE/BOUNDARY_CONFIG_REVIEW/SELECT_FACT/
                             -- SELECT_LINEAGE/DERIVED_REBUILD/NO_COPY_ARCHIVE_EVIDENCE/
                             -- NO_COPY_EPHEMERAL
rowIdentity { kind, columns[], storageTypes[], collation[], nullRule }
ingestionBoundaryKind        -- typed boundary union kind
temporalRuleRef              -- section 4.2 or stricter machine rule
mutationClass                -- immutable/append-only/mutable/derived/ephemeral
openStatePredicate           -- machine-checkable predicate or "none"
atomicClosureGroup           -- sale/return/receivable-payment/cash-session/opname/
                             -- journal/fraud/attachment/master/none
closureEdges[]               -- parent/child/reverse/polymorphic/reversal lineage
polymorphicResolverRefs[]    -- audit/fraud/attachment object resolvers
economicEffectRule           -- hot/baseline/reference/archive-only/quarantine decision input
copySeedRules[]              -- hot/open-state/lineage seeds
reportingOwnerRule           -- archive/exact/crossing owner semantics WS-03e
conservationAccount          -- qty/debit/credit/value/cash/clearing/receivable/fraud-count
quarantineBehavior           -- critical/noncritical, fail or resolution workflow
partitionPriorityTieBreaker  -- explicit integer, no implicit prose priority
```

Registry juga memuat resolver declarative minimum:

```text
sale_document         -> sale_documents.ref_id
payment_allocation    -> payment_allocations.id + parent sale
movement              -> movements.id
sales_return_document -> sales_return_documents.id
cash_session          -> cash_sessions.id
audit_event           -> audit_events.id
journal               -> accounting_journal_entries.id
attachment            -> attachments.id
receivable_document   -> receivable_documents.id
receivable_payment    -> receivable_payment_documents.id
```

FK-only closure tidak cukup. Resolver menghasilkan canonical object identity `(objectType,objectIdCanonical)` dan reverse closure edges.

### 5.3 Atomic closure groups

Closure groups minimum yang harus executable sebagai selection rules:

1. **sale group**: sale + semua movement lines + semua payment allocations + sale journal + fraud evidence + attachments + audit/approval lineage yang direferensikan.
2. **return group**: return + semua lines + refund allocation + repayment claim + reversal + original sale/payment/movement/journal.
3. **receivable payment group**: payment document + semua tenders + semua allocations + reversal chain + journal + invoices touched.
4. **cash session group**: session + seluruh financial operational rows + journal lines + drawer decisions yang menyebut session itu.
5. **opname group**: session + lines + observations + interim movements + adjustments + journals/approvals.
6. **journal group**: entry + semua lines + reversal/correction closure recursive.
7. **fraud finding group**: finding + sources + scan run + full review chain + audit events + quarantine rows.
8. **attachment group**: blob + attachment + links + events untuk object target selected.

Group ini atomic: copy planner tidak boleh memilih subset ekonomi yang membuat equation/recursive lineage terputus. Jika group terlalu besar, resolver adalah quarantine/owner decision, bukan partial copy silent.

### 5.4 Partition oracle

Input row canonical minimal: table, typed row identity, ingestion boundary proof, canonical business/effect time atau interval state, mutation class, referential/live-state flags, exact conversion feasibility, economic effect rule, closure membership, quarantine flags.

Output tepat satu partisi:

1. `REJECT_QUARANTINED` — timestamp malformed/impossible, critical conversion impossible, boundary/registry inconsistency, atau unresolved critical closure break.
2. `REFERENCE_COPY` — row lama yang dibutuhkan untuk FK/evidence/open-state closure tetapi tidak mempengaruhi opening equation secara langsung.
3. `EXACT_ACTIVITY_COPY` — canonical business/effect time `>=E0` dan eligible hot/copy-forward.
4. `BASELINE_EFFECT` — canonical business/effect time `<E0` dan economic effect-nya terwakili dalam opening baseline atau wajib physically copied sebagai fact lineage baseline-proof.
5. `ARCHIVE_ONLY_DETAIL` — historis closed/terminal, tidak live-referenced, tidak memengaruhi opening state.

Truth table tie-breaker wajib:

| Kondisi | Partisi |
|---|---|
| critical malformed/quarantine | `REJECT_QUARANTINED` |
| business/effect `>=E0` dan eligible hot | `EXACT_ACTIVITY_COPY` |
| business/effect `<E0` dan mempengaruhi opening equation | `BASELINE_EFFECT` |
| business/effect `<E0`, tidak mempengaruhi opening equation, tetapi ditarik lineage/FK live | `REFERENCE_COPY` |
| closed terminal, tidak live-linked, tidak mempengaruhi opening | `ARCHIVE_ONLY_DETAIL` |

`REFERENCE_COPY` tidak boleh menjadi aktivitas ekonomi kedua. `BASELINE_EFFECT` boleh physically copied untuk lineage/proof, tetapi projection/federation harus memperlakukannya sebagai baseline-proof, bukan exact hot activity.

Invariants executable:

- disjointness dan completeness atas typed boundary universe pada `S`;
- no double representation antara exact activity, reference, baseline effect, archive-only;
- conservation qty, debit, credit, cash, clearing, receivable outstanding, dan value terhadap archive source aggregate;
- deterministic ordering/hash;
- snapshot/typed-boundary pinning;
- zero unresolved critical quarantine untuk GO.

Online pre-copy hanya staging optimization. Final closeout wajib recompute pada final frozen snapshot yang sama. Backdating/postdating tidak dipercaya sebagai kebenaran fisik, tetapi tidak boleh menghasilkan gap/double-count. Oracle wajib tetap: purchase `+10`, sale ingestion-baru backdated `-4`, sale valid post-cutoff `-2` menghasilkan qty final `4`, bukan double-count `0` atau gap `8`.

### 5.5 Key/idempotency closure registry

Selective copy tidak boleh membuat business key atau integer identifier archive-only dapat direuse. `archive-cutoff-key-idempotency-registry.v1` adalah artifact streaming/digest yang meng-cover seluruh source keys relevan, termasuk rows `ARCHIVE_ONLY_DETAIL`, bukan hanya rows hot/copy.

Entry logical minimum per key family:

```text
keyFamilyId, table, keyColumns[], keyKind = business|integer|idempotency|document-sequence
sourceKeyCount, sourceKeyMembershipDigest, sourceKeyOrdering
integerHighwater?, sequenceHighwater?, idempotencyKeyDigest?
postingRequestEvidenceDigest?, collisionRule, reusePreventionRule
boundaryUniverseBindingDigest
```

Aturan wajib:

1. Integer rowid/key tail archive-only tidak boleh direuse; highwater harus divalidasi ulang saat finalization, bukan hanya saat pre-copy.
2. Idempotency/posting-request keys untuk selected rows harus physically/semantically tersedia sesuai WS-03d, sedangkan metadata all-key registry tetap membuktikan collision surface archive-only.
3. Document numbering/sequence highwater tidak boleh reset; inactive master/config yang memengaruhi key generation tetap full-reference.
4. Registry digest di-bind ke boundary manifest dan finalization report. Missing/mismatch adalah correctness failure, bukan operational hardening optional.
5. Registry tidak mensubstitusi row-level typed boundary; ia melengkapi boundary dengan key uniqueness/reuse prevention lintas archive/exact.

## 6. Boundary manifest v1 amended — schema logical exact

Manifest root object critical minimum:

```text
schemaVersion, manifestId, environment, installationId, executionWindow
actor, technicalApprover, economicApprover, ownerDecisionRefs[]
versions { app, gitCommit, schemaDescriptor, selection, conversion,
           report, partition, partitionRegistry, canonicalizationSuite,
           timezoneCompiler, inventoryBaseline, accountingBaseline,
           openStateBaseline, fraudClosureRegistry, trustBundle,
           keyIdempotencyRegistry, schemaDescriptorAlgorithm }
boundary { cutoffPolicy, E0Utc, B0, businessTimezone,
           timezoneDatabaseVersion, compilationDigest,
           selectionPredicateHash, compatibilityNotesDigest }
snapshot { snapshotId, freezeIdentity, databaseInstanceId,
           semanticSnapshotChecksum, semanticSnapshotAlgorithm,
           fraudPaymentInputDigest, fraudPaymentInputAlgorithm,
           archiveByteDigest, archiveSizeBytes, perTableBoundaries[] }
registry { partitionRegistryContentId, registryDigest, tableCount,
           closureResolverDigest, atomicGroupDigest }
keyRegistry { contentId, digest, sourceKeyCount,
              businessKeysDigest, integerHighwaterDigest,
              idempotencyKeysDigest, sequenceHighwaterDigest,
              boundaryUniverseBindingDigest }
canonicalization { suiteVersion, goldenVectorsDigest }
schemaIdentity { descriptorContentId, descriptorDigest, sourceUserVersion,
                 targetUserVersion?, migrationChainDigest,
                 sourceSchemaDigest, targetPreloadSchemaDigest?,
                 expectedFinalSchemaDigest?, runtimeCoherenceClass }
partition { algorithm, universeRuleVersion, perTableCounts, perPartitionCounts,
            aggregateDigests, quarantineDigest, conservationEquations[],
            archiveUniverseReconciliationDigest }
artifacts[] { role, contentId, byteCount, mediaType, locatorHint?,
              digestAlgorithm, required, custodyClass }
baseline { inventoryInputDigest, inventoryOutputDigest, inventoryExceptionDigest,
           accountingInputDigest, accountingOutputDigest, accountingExceptionDigest,
           clearingOutputDigest, receivableOutputDigest,
           cashSessionOutputDigest?, opnameOutputDigest?,
           returnableSaleResolutionDigest, creditStateDigest,
           resolutionDigest, sourceBoundaryRefs, equations[] }
fraudClosure { registryDigest, scanCoverageMode, finalScanRunId?,
               scannedThroughH?, unscannedTailDecisionRef?,
               inputHighwaters[], inputDigests[], equivalenceProofDigest }
validation { partitionOracleDigest, canonicalizationVectorDigest,
             readOnlyDrillDigest, restoreDrillDigest, freezeReconciliationDigest,
             federatedBridgeDigest, projectionCompletenessDigest,
             reportCoverageDigest, reconciliationDigest, negativeTestDigest,
             closureMeasurementDigest, scaleControlDigest }
chainInputs { archiveTerminalEvidenceDigest, archiveSealDigest,
              preCutoverAnchorDigest, em6CompatibilityMode }
ownerDecisions[] { gateId, decisionRef, decisionDigest, chosenOption,
                   artifactRefs[], witnessTranscriptId }
approvals[] { approvalId, kind, actor, witnessTranscriptId, approvedArtifactDigest,
              approvalPayloadDigest, createdUtc }
trustBundleRef { contentId, digest, trustedFingerprint, keyEpoch,
                 custodyCatalogDigest, verificationReportDigest }
policies { rollbackPolicyArtifactId, rollbackPolicyDigest,
           quarantinePolicyArtifactId, quarantinePolicyDigest }
rollbackIncarnation { installationId, databaseInstanceId, snapshotId,
                      incarnationId, branchSequence, continuityMarkerDigest? }
extensions?
signature { algorithm, payloadEncoding, fingerprint, keyEpoch,
            canonicalPayloadHash, signature }
```

Critical-field missing, unknown schema/registry/version, wrong environment/role, wrong fingerprint/key epoch, missing owner decision gate, production bridge evidence absent, rehearsal artifact dipresentasikan sebagai production, atau optional field encoding ambiguous harus fail-closed. Path/locator hanya diagnostic; identity adalah content id dan role. Basename collision tidak pernah cukup.

`environment` adalah `production|rehearsal|fixture`. `role` minimum: `archive`, `archive-seal`, `exact-target`, `baseline-input`, `baseline-output`, `exception-report`, `resolution`, `projection`, `validation`, `approval`, `witness`, `rollback-drill`, `partition-registry`, `fraud-closure-registry`, `canonicalization-golden-vectors`, `schema-descriptor`, `trust-bundle`, `rollback-policy`, `quarantine-policy`, `returnable-sale-resolution`, `freeze-reconciliation`, `post-cutover-closure-attestation`, `key-registry`, `closure-tail-measurement`.

## 7. Opening baseline schema v1 per domain

Semua baseline tables/artifacts memakai exact integer/scaled units, canonical digest labels, source boundary references, algorithm versions, exception status, dan canonical row hash. Tidak ada baseline yang hanya net saldo tanpa lineage/equation.

### 7.1 Inventory cost semantics v1

Owner gate cost semantics ada di section 15. Default teknis yang kompatibel dengan HEAD adalah **company-wide cost authority dengan per-location quantity/value decomposition**. Per-location cost authority adalah perubahan semantik besar dan tidak boleh dipilih implementer tanpa owner decision tertulis.

Untuk mode default, baseline memiliki dua grain:

`inventory_company_cost_baseline_v1` per `itemId`:

```text
itemId
qtyScaled                       -- sum signed qty_scaled semua movement effect <E0
costedQtyScaled                 -- denominator exact moving-average state
costSumMinorUnits               -- numerator exact sum(qtyScaled * unitCostMinor);
                                 -- unit adalah minor x scaled qty, bukan saldo minor biasa
stateFlags                      -- depletedToZero, zeroDenominator, negativeDenominator,
                                 -- unvaluedPositiveStock, costEvidenceComplete
sourceMovementCount
sourceMovementDigest
sourceMovementHighwater
movementExpansionDigest
companyStateHash
```

`inventory_location_quantity_baseline_v1` per `(itemId,locationId)`:

```text
itemId, locationId
qtyScaled                       -- decomposition exact per location expansion
costedQtyScaled                 -- aggregate signed qty untuk rows costed pada location expansion
costSumMinorUnits               -- sum(qtyScaled*unitCostMinor) pada location expansion;
                                 -- rows tanpa unitCost menambah qty tetapi tidak menambah numerator/denominator
sourceMovementCount
sourceMovementDigest
partitionContributionsDigest
conservationLinkage
exceptionStatus
baselineRowHash
```

Aturan derivation:

1. ambil semua movement `BASELINE_EFFECT` sampai final typed boundary;
2. urutkan canonical berdasarkan business/effect time lalu ingestion key/row identity tie-breaker;
3. expand movement location deltas memakai registry dengan rule HEAD canonical: signed qty negatif memengaruhi `from_loc`, signed qty positif memengaruhi `to_loc`; transfer out/in adalah pasangan rows ber-unit-cost sama yang net-zero company tetapi mengubah decomposition lokasi; satu fact transfer tidak boleh di-split menjadi dua economic effects atau double-count;
4. hitung state exact sesuai conversion version WS-01/WS-02 yang berlaku sebagai aggregate signed costed movements (`sum(qtyScaled)` dan `sum(qtyScaled*unitCostMinor)`), dengan tie/order digest deterministic untuk evidence walau aggregate commutative;
5. jangan memasukkan movement `>=E0` ke baseline;
6. jangan menyalin movement lama sebagai activity exact hanya untuk valuation;
7. jangan menyimpan rounded moving-average unit cost sebagai state authority;
8. conserve `sum(company qty)` dan `sum(location qty)` serta numerator/denominator cost terhadap aggregate archive;
9. expose depleted/zero denominator dan unvalued stock state cukup untuk melanjutkan write path pasca-cutover.

Equation conservation minimum:

```text
sumLocations(qtyScaled) == company.qtyScaled
sumLocations(costedQtyScaled) == company.costedQtyScaled
sumLocations(costSumMinorUnits) == company.costSumMinorUnits
company baseline + hot costed movements == full-history oracle cost state
```

Oracle continuation wajib mencakup 1 dan 100 post-cutover movements berurutan, termasuk purchase cost berbeda, sale outbound cost, transfer, reversal, positive/negative adjustment, unvalued stock, depleted-to-zero repurchase, dan denominator mendekati nol. Rounded-unit-cost trap harus red bila implementasi hanya menyimpan unit cost bulat.

### 7.2 Accounting GL dimensional baseline

`accounting_gl_baseline_v1` grain minimum:

```text
accountCodeSnapshot / accountId
counterpartyType?, counterpartyId?
locationId?, originLocationId?, itemId?
paymentChannelCode?, bankId?, cashSessionId?
sourceType?, sourceIdCanonical?, sourceLineKey?, transferReference?, taxDimension?
debitMinor, creditMinor, signedBalanceMinor
journalCount, journalLineCount
firstDocumentDate?, lastDocumentDate?
sourceJournalDigest, sourceLineDigest
sourceBoundaryRef
conservationEquationRef
exceptionStatus
baselineRowHash
```

Dimension vector tidak boleh direduksi menjadi account+location. Nullable dimension tetap canonical; unknown/null berbeda dari absent. Baseline harus cukup untuk trial balance, cash reconciliation, inventory account reconciliation, counterparty receivable, clearing, dan audit dimension detail.

### 7.3 Clearing lots baseline

`clearing_lot_baseline_v1` per unresolved lot:

```text
locationId, paymentChannelCode, bankId
lotSequenceCanonical
lotDate, sourceJournalId, sourceLineNo
originalDebitMinor, consumedDebitMinor, remainingDebitMinor
creditExcessMinorByDimension
sourceEvidenceRefs[]
sourceHighwater, sourceDigest
fifoOrderingDigest
exceptionStatus
baselineRowHash
```

Clearing tidak boleh netted. Settlement evidence tidak menunjuk sale/payment origin; registry tidak boleh mengklaim direct sale lineage yang tidak ada. Replay memakai journal lines account `1020` per `(location,channel,bank)` sampai `E0`, ordered `document_date,posted_at,journal_no,line_no`, debit membentuk lot, credit consume FIFO, credit excess disimpan terpisah. Post-cutover replay exact dimulai dari baseline lots ini.

### 7.4 Receivable/credit baseline

`receivable_position_baseline_v1` grain minimum:

```text
receivableId/documentNo, customerId, originLocationId
documentDate, dueDate
initialOutstandingMinor
netPaymentAllocationMinor
netPaymentReversalMinor
cancellationMinor
outstandingMinor
lastPaymentReceivedAt?, lastPaymentRecordedAt?
derivedStatus
creditPolicySnapshotHash, holdStateDigest, evaluationStateDigest
journalLineageDigest
allocationLineageDigest
cancellationLineageDigest
sourceBoundaryRef
exceptionStatus
baselineRowHash
```

Open/partial positions menarik full allocation/cancellation lineage tanpa batas umur. Bila payment/reversal facts physically copied, baseline menyimpan equation proof dan lineage digests; fact tidak dihitung ulang sebagai activity. `original_amount_unknown` tetap live-state closure dengan exception explicit, bukan silently zero.

### 7.5 Cash session closure/baseline

Cash session adalah atomic economic closure group. Mode continuation dipilih owner gate cash pada section 15. Untuk semua mode, manifest harus menyimpan proof decomposition per selected session:

`cash_session_closure_baseline_v1`:

```text
cashSessionId, locationId, openedAt, closedAt?
openingFloatMinor
cashSaleTenderedMinor
saleChangeMinor
counterReceivableTendersMinor
counterReceivableReversalTendersMinor
drawerCashRefundsMinor
drawerCashRefundReversalsMinor
expectedDrawerCashMinor
countedCashMinor?, signedDifferenceMinor?
journalCashLinesDigest
operationalRowsDigest
closureCompletenessDigest
sourceBoundaryRef
exceptionStatus
baselineRowHash
```

Equation:

```text
expectedDrawerCashMinor =
  openingFloatMinor
+ cashSaleTenderedMinor
- saleChangeMinor
+ counterReceivableTendersMinor
- counterReceivableReversalTendersMinor
- drawerCashRefundsMinor
+ drawerCashRefundReversalsMinor
```

Bila mode full atomic copy dipilih, baseline ini adalah proof/conservation artifact, bukan sumber double-count. Bila mode session-grain baseline dipilih, baseline menjadi genesis input dan decomposition per source type tetap wajib. Selector hanya `opened_at>=E0 OR closed_at>=E0` tidak pernah cukup.

### 7.6 Opname active-session baseline

Active opname straddler mengikuti owner gate opname. Bila owner memilih signed per-session baseline atau delta copy, artifact wajib:

`opname_session_baseline_v1`:

```text
sessionId, lineId, itemId, locationId
initialMovementHighwaterId H0
bookQtyScaledAtH0
companyCostedQtyScaledAtH0
companyCostSumMinorUnitsAtH0
movementDeltaDigest H0..E0
interimMovementDigest
observationDigest
adjustmentLineageDigest
sourceBoundaryRef
exceptionStatus
baselineRowHash
```

Baseline inventory tunggal pada `E0` menggabungkan movement `(H0,E0)` sehingga tidak boleh dipakai sebagai book qty pada `H0`. Tidak ada opsi silent “biarkan saja”.

### 7.7 Returnable-sale boundary artifact

Returnable-sale strategy dipilih owner gate. Manifest wajib menyimpan `returnableSaleResolutionDigest` dan salah satu mode berikut:

1. `FEDERATED_OPERATIONAL_RESOLVER` — resolver version, read-only archive projection evidence, capsule/authorization write path contract, negative proof bahwa mutation tidak silently memakai hot-only data.
2. `SIGNED_RETURNABLE_CAPSULE` — capsule schema version, per-sale remaining qty/payment/journal/cost digest, invalidation rule deterministic, artifact digest.
3. `OWNER_MAX_RETURN_AGE` — policy artifact content id, max age, effective date, owner decision digest, enforcement/error contract.
4. `FULL_RETURNABLE_COPY` — selector digest, count/byte measurement, inflation proof, owner acceptance; ini hampir selalu tidak layak pada production scale dan tidak boleh default.

Tanpa salah satu artifact/mode, return pasca-cutover untuk sale pre-`E0` harus fail-closed dengan error eksplisit; migration production tetap NO-GO karena operational closure tidak lengkap.

## 8. Fraud closure registry v1 dan forensic closure

### 8.1 Fraud closure registry

`archive-cutoff-fraud-closure-registry.v1` adalah artifact machine-checkable per rule family. Entry minimum:

```text
ruleFamilyId/ruleId
ruleVersion
inputTables[]
inputObjectResolvers[]
rollingWindowHours/days/calendarSemantics
checkpointKey/highwaterSemantics
dedupeKey
activePolicyVersionDigest
locationOverrideRule
evidenceTablesRequired[]
unresolvedFindingPredicate
reviewChainClosure
scanRunClosure
postCutoverScanMode       -- hot-only-plus-archive-federated atau mode lain owner-approved
archiveEvidenceNeed       -- none/reference/archive-federated/full-copy
equivalenceFixtureRef
```

Input minimum scanner HEAD mencakup cash sessions, sale line/payment evidence, movements, sale documents, audit events, returns/lines, refund allocations/claims, dan repayment/noncash evidence sesuai rule family yang aktif. Rolling cumulative cash divergence/aggregation 30 hari tidak boleh hilang hanya karena hot cutoff 14 hari.

### 8.2 Scan coverage declaration

Manifest harus memilih tepat satu:

```text
SCANNED_THROUGH_H {
  finalScanRunId, scanRunDigest, inputHighwaters[], inputDigests[],
  coverageStatus="complete", scannedThroughH=true
}

UNSCANNED_ARCHIVE_TAIL_QUARANTINED {
  unscannedTailDecisionRef, quarantinePolicyDigest,
  inputHighwaters[], unscannedTailDigest, ownerWitnessTranscriptId
}
```

`scannedThroughH=true` bukan boolean self-assertion yang cukup; verifier wajib merecompute coverage dari scan run, input highwaters/digests, dan fraud closure registry. Memajukan checkpoint ke `H` tanpa salah satu mode itu dilarang. Fraud checkpoints hanya derived/rebound sesuai WS-03d; tidak boleh copy mentah atau dimajukan melewati evidence yang benar-benar dipindai.

### 8.3 Forensic/economic exception gate

Exception/fraud forensic gate minimal tetap: adjustment pairs berlawanan dalam freeze window, qty-zero value-delta, revaluation spike/drop, over/under-costed simetris, impossible denominator, per-location mismatch, manual/high-permission adjustment, depleted-to-zero lalu cost non-zero, timestamp invalid/future/cluster, allocation reversal anomaly, cash session closure inconsistency, clearing FIFO anomaly, returnable lineage putus, dan open-state lineage putus.

Critical exception wajib resolution `accepted-explained`, `corrected-before-freeze`, atau `excluded-by-domain-rule` dengan actor/owner witness. Technical hash approval dan economic baseline approval terpisah; keduanya wajib. Dua adjustment legitimate yang menaikkan valuation 60.000 pada qty sama boleh reconcile secara hash, tetapi tetap exception dan menolak signing sampai economic approval eksplisit.

Post-cutover equivalence fixture wajib membuktikan scan hot+federated archive menghasilkan findings/checkpoint equivalent dengan scan full-history untuk rolling window relevan. Fixture minimum mencakup pola yang mulai 15–30 hari sebelum `E0` dan berlanjut sesudah `E0`.

## 9. External trust bundle v1, approvals, dan key epoch

`archive-cutoff-trust-bundle.v1` adalah external trust input, bukan artifact yang diverifikasi. Bundle minimum:

```text
trustBundleVersion, environment, installationId
custodyCatalog { version, contentId?, digest, monotonicCatalogSequence }
keyEpochs[] {
  keyEpoch, fingerprint, algorithm="Ed25519",
  validFromEventDigest, validUntilEventDigest?,
  status=active|retired|compromised,
  previousEpochDigest?, rotationWitnessDigest?,
  compromiseWitnessDigest?
}
externallyCapturedFingerprint { fingerprint, keyEpoch, capturedAtUtc,
                                capturedBy, captureWitnessDigest }
witnessTranscriptSchemaRef
approvalPayloadSchemaRef
verificationReportDigest
```

### 9.1 Signature payload exact

Untuk pre-cutover manifest, payload unsigned adalah root manifest canonical JSON dengan properti `signature` absent sepenuhnya, bukan `null`:

```text
manifestPayloadBytes = utf8(canonicalJson(manifestWithoutSignature))
canonicalPayloadHash = sha256(manifestPayloadBytes)
manifestSigningPreimage =
  "kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1\0"
  || raw32(canonicalPayloadHash)
signatureBytes = Ed25519_sign(manifestSigningPreimage, ownerPrivateKey)
```

Untuk post-cutover attestation, formula sama dengan root attestation dan domain `kasir-sendiri/archive-cutover-closure-attestation-signature/v1`. JSON field `signature.signature` menyimpan 64 byte signature sebagai strict canonical base64: alphabet RFC 4648, padding yang benar, decode encode round-trip exact, tanpa whitespace. `algorithm` tepat `Ed25519`; `payloadEncoding` tepat label domain signature yang dipakai. `canonicalPayloadHash` lowercase hex hanya representasi JSON; preimage memakai raw bytes.

Canonical JSON manifest suite ini berbeda dari helper approval HEAD yang menolak bigint. Implementer tidak boleh “memperbaiki” incompatibility dengan mengubah encoding diam-diam; harus memakai suite artifact-class yang benar atau memfailkan input yang berada di luar budget/representasi suite.

Aturan:

1. Private key tidak pernah masuk database, artifact, audit log, proof summary, repository, lane output, atau transcript.
2. Fingerprint/key epoch dibaca operator dari owner-controlled custody record/write-protected/offsite catalog, bukan artifact root atau database yang sedang diverifikasi.
3. Witness transcript menghubungkan identity key, actor, owner approval, artifact content ids, canonical payload hash, execution window, dan waktu signing.
4. Approval payload artifact harus content-addressed. Technical hash approval dan economic baseline approval adalah kind berbeda; keduanya wajib untuk boundary signing.
5. Custody catalog harus monotonic. Epoch reuse, overlapping active epochs, rotation tanpa witness, compromise evidence mismatch, atau fingerprint tidak cocok fail-closed.
6. Archive seal, boundary manifest, exact genesis, closure attestation, dan post-cutover evidence dapat memakai epoch berbeda hanya bila trust bundle membuktikan rotation chain. Verifier harus dapat membedakan legitimate rotation dari backdated/reused epoch.
7. Satu authority per `(installationId,databaseInstanceId,snapshotId,incarnationId,branchSequence)`. Dua manifest valid dari key yang sama untuk tuple sama adalah fork evidence dan tidak memberi authority otomatis; lihat section 12.

Pipeline verifier wajib:

1. parse dan reject schema unknown/missing critical;
2. validate environment, installation, roles, artifact uniqueness;
3. resolve content ids dan recompute artifact digests;
4. recompute canonicalization vectors, typed boundaries, partition counts/conservation equations dari frozen snapshot evidence;
5. recompute timezone compilation, baseline equations, fraud closure coverage, schema descriptor, freeze reconciliation, key/idempotency registry, dan closure tail measurement;
6. validate owner decision gates dan policy artifact digests;
7. validate technical/economic approvals dan witness custody terhadap external trust bundle;
8. validate EM6 mode, reporting bridge evidence, rollback/incarnation linkage;
9. validate archive immutable/read-only drill;
10. baru verify signature Ed25519.

Signing hanya setelah langkah validasi generator pass. Verifier tetap independent dan tidak boleh mempercayai klaim “sudah valid”.

## 10. Two-phase chain pre/post cutover

### 10.1 Pre-cutover boundary chain

Pre-cutover manifest hanya men-sign evidence yang sudah ada sebelum authority cutover diberikan. Ia tidak memuat `exactGenesisAuditEventHash`, EM6 output checksum, EM7 accepted report hash, atau first post-cutover evidence hash.

Manifest menyimpan `preCutoverAnchorDigest` non-circular:

```text
preAnchorPreimage =
  "kasir-sendiri/archive-cutoff-boundary-chain/v1\0"
  || text32("pre-cutover-anchor")
  || presentDigest(archiveTerminalEvidenceDigest)
  || presentDigest(archiveSealDigest)
  || presentDigest(partitionRegistryDigest)
  || presentDigest(schemaDescriptorDigest)
  || presentDigest(freezeReconciliationDigest)
preCutoverAnchorDigest = sha256(preAnchorPreimage)
```

Setelah manifest sealed, chain artifact external menghitung:

```text
boundaryChainLink =
  sha256("kasir-sendiri/archive-cutoff-boundary-chain/v1\0"
         || text32("boundary-manifest-link")
         || raw32(preCutoverAnchorDigest)
         || raw32(boundaryManifestDigest))
```

Artifact chain link adalah content-addressed validation artifact; ia tidak ditulis kembali ke manifest sehingga tidak circular.

### 10.2 Post-cutover closure attestation

`kasir-sendiri.archive-cutover-closure-attestation.v1` minimum:

```text
schemaVersion, attestationId, environment, installationId,
preCutoverManifestContentId, preCutoverManifestDigest,
boundaryChainLinkDigest,
exactGenesisAuditEventHash,
em6CompatibilityMode, em6ReportChecksum,
em6EvidenceManifestHash?, em6EvidenceChainDigest?,
em7AcceptedReportHash,
firstPostCutoverEvidenceHash,
migrationExecutionEvidenceDigest,
postCutoverReconciliationDigest,
rollbackIncarnation { incarnationId, branchSequence, continuityMarkerDigest? },
approvals[], witnessTranscriptId,
signature { algorithm, fingerprint, keyEpoch, canonicalPayloadHash, signature }
```

Closure chain:

```text
closureChainHead =
  sha256("kasir-sendiri/archive-cutoff-boundary-chain/v1\0"
         || text32("post-cutover-closure")
         || raw32(boundaryChainLinkDigest)
         || raw32(exactGenesisAuditEventHash)
         || text32(em6CompatibilityMode)
         || raw32(em6ReportChecksum)
         || presentDigest(em6EvidenceManifestHash)
         || presentDigest(em6EvidenceChainDigest)
         || raw32(em7AcceptedReportHash)
         || raw32(firstPostCutoverEvidenceHash)
         || raw32(postCutoverReconciliationDigest))
```

Presence optional tidak boleh zero-filled. Bila mode fixture/rehearsal tidak memiliki external EM6 streaming chunks, attestation harus memakai tagged absent/presence dan environment mode yang sah. Production harus memakai `production-streaming-em6` sesuai section 14.

Chain acyclic mengikuti causality:

```text
archive terminal evidence
  -> signed archive seal
  -> pre-cutover boundary manifest
  -> exact operational genesis audit event
  -> EM6 streaming report/checksum
  -> EM7 hash-lock atas report_hash
  -> first exact post-cutover evidence event
  -> closure attestation/chain head
```

Verifier memilih authoritative head hanya melalui closure attestation yang cocok dengan trust bundle, incarnation, environment, dan pre-cutover manifest. Tidak ada field manifest pre-cutover yang diisi post-hoc.

## 11. Freeze fencing, archive-universe reconciliation, immutable archive

### 11.1 Freeze/fencing protocol

Freeze production wajib menghasilkan artifact `freeze-reconciliation` berisi:

```text
freezeWindow { startedUtc, completedUtc, actor }
fencing { mechanism, token, ownerWitnessDigest, noWriterEvidenceDigest }
snapshotCopyOrdering []
perTableArchiveScan[] { table, archiveRowCount, archiveRowDigest,
                        declaredUniverseCount, declaredUniverseDigest,
                        outsideDeclaredCount, outsideDeclaredDigest }
fileSet [] { pathRole, byteCount, sha256, sidecarExpected }
authoritativeArchiveRef, workingCopyRefs[]
```

Protokol minimum:

1. masuk maintenance/stop-writer mode dan catat fencing token/witness sebelum final boundary capture;
2. checkpoint/backup konsisten dan close database legacy sesuai runbook;
3. verify tidak ada `-wal`/`-shm` pending pada authoritative archive file;
4. capture final typed boundary dan frozen snapshot descriptor;
5. scan seluruh archive per table dan bandingkan count/digest dengan declared universe;
6. semua rows archive harus tercakup typed boundary union; `outsideDeclaredCount>0` fail-closed;
7. hitung canonical archive byte digest, semantic snapshot checksum, row digest, size, schema identity;
8. buat archive seal artifact dan witness;
9. sign seal/boundary hanya setelah validation pass.

Concurrent writer negative drill wajib: writer yang masuk setelah boundary capture tetapi sebelum seal harus terdeteksi sebagai digest/count/file mutation atau fencing failure. Tidak ada klaim freeze valid hanya karena hash final cocok dengan file yang berubah.

### 11.2 Immutable archive enforcement

Runtime wajib memakai dedicated `openArchiveReadOnly` atau setara: SQLite `readOnly:true`, tidak memakai durable writable opener, tidak menjalankan write pragmas/migration/checkpoint/repair, dan tidak membuat sidecar di archive directory. Reporting/projection membaca verified copy-on-read bila memungkinkan; sealed original bukan working file. Hash-before/hash-after tiap session; logical write ditolak; satu byte corrupt menyebabkan fail sebelum query. OS read-only permission hanya defense-in-depth.

Manifest harus menyatakan file mana authoritative archive dan bagaimana working copies diverifikasi. Copy byte-identical bukan installation baru; ia restore/clone evidence sesuai section 12.

### 11.3 Production tail closure measurement

Sebelum freeze/signing production, artifact `closure-tail-measurement` version `archive-cutoff-tail-measurement.v1` wajib dibuat dari frozen production snapshot atau snapshot rehearsal production-copy yang owner tentukan, lalu diwitness. Artifact berisi query/version, parameter `E0/H`, counts, age histogram, sums exact, digest row-set bila row-set menjadi closure input, estimasi bytes, dan owner/quarantine consequence. Measurement minimum:

1. open/partial receivable tail: count per derived status, oldest document date, max due date, sum outstanding;
2. allocations/payment documents pre-`E0` yang ditarik open receivables: allocation count, distinct payment docs, min/max `received_at`, row-set digest;
3. unverified refund claims tail: count, age range, sum amount;
4. open cash sessions tail: count, age range, associated row-count/byte estimate untuk atomic group;
5. active opname sessions: count, min/max `initial_movement_highwater_id`, gap distribution `H0` terhadap `E0`;
6. unresolved clearing lots hasil replay account `1020` sampai `E0`: count lots per `(location,channel,bank)`, oldest lot date, remaining minor, credit excess minor;
7. unreviewed fraud findings tail: count, min/max detected time, unresolved source lineage digest;
8. potentially returnable pre-`E0` sales menurut selector closure audit: count, digest, estimasi bytes dan expansion row counts bila full-copy dipilih.

Bila tail besar atau closure strategy menghasilkan copy inflation, engine tidak boleh tetap GO hanya karena hot window 14 hari. Hasil harus masuk owner decision/quarantine dan digest measurement masuk `validation.closureMeasurementDigest`.

## 12. Rollback, incarnation, clone, dan fork protocol

### 12.1 Identity incarnation

`archive-cutoff-incarnation-v1` mendefinisikan:

```text
incarnationKey = (installationId,databaseInstanceId,snapshotId,incarnationId,branchSequence)
incarnationId = deterministic content id atas owner-approved migration/rollback event
branchSequence = monotonic integer per installation/database instance lineage
```

Clone byte-identical adalah restore/rollback incident atau legitimate restore, bukan distinct installation. Restore pada hostname/path berbeda tetap installation/database lineage sama bila `installationId` dan continuity identity sama.

### 12.2 Content-bound policies

Rollback/quarantine policy harus required content-addressed artifacts, bukan string reference longgar. Policy minimum menyatakan:

- kondisi rollback pre-cutover dan post-cutover;
- restore-only rule;
- treatment writes pasca-cutover;
- quarantine/replay procedure;
- owner approval/witness requirements;
- retention/destruction evidence;
- fork detection/reporting.

Perubahan policy mengubah digest dan memerlukan owner amendment. Manifest yang menunjuk digest lama tidak berubah secara retroaktif.

### 12.3 Fork-choice rule

Verifier tidak boleh memilih branch hanya dari timestamp atau nama file. Authority valid adalah satu chain head yang:

1. cocok dengan `(installationId,databaseInstanceId)` external identity;
2. merujuk pre-cutover manifest/snapshot valid;
3. mempunyai monotonic owner-witnessed rollback/continuation sequence;
4. tidak punya competing signed head pada sequence sama;
5. mempunyai closure attestation terbaru yang owner-approved untuk incarnation aktif.

Dua competing signed manifests/closure heads adalah fork evidence. Sistem harus fail-closed dan memerlukan owner rollback attestation; tidak ada automatic winner.

### 12.4 Rollback setelah cutover

Rollback post-cutover restore-only ke terminal protected backup/archive sesuai WS-05. Tidak ada merge otomatis writes baru ke database lama. Writes pasca-cutover masuk quarantine/replay procedure owner-approved. Negative drills wajib clone pre-cutover replay, rollback setelah first post-cutover write, dua competing signed manifests, restore pada installation/hostname/path berbeda, epoch reuse/backdated rotation, dan continuity marker mismatch.

## 13. Schema descriptor v1

`archive-cutoff-schema-descriptor-v1` adalah canonical identity untuk schema source/target yang di-bind ke manifest. Integer `user_version` saja tidak pernah cukup.

### 13.1 Isi descriptor

Descriptor minimum:

```text
schemaDescriptorVersion, environment, installationId, databaseInstanceId
capturedAtUtc, capturePhase = source-final|target-preload|target-final
sqliteVersion, pageSize, encoding, applicationId?, userVersion, schemaVersion
migrationChain[] { laneLabel, migrationVersion, script/contentDigest?, appliedEvidenceDigest? }
objects[] {
  type=table|index|trigger|view,
  name, tableName?, sqlNormalized,
  columns[] { ordinal, name, declaredType, notNull, defaultValue?, primaryKeyOrdinal?,
              collationEffective, generatedKind? },
  constraints[] { kind, columns[], referencedTable?, referencedColumns?, onDelete?, onUpdate? },
  withoutRowid?, strict?
}
pragmas[] { name, valueCanonical, identityRelevant }
emMarkers { em6?, em7?, em8?, em9?, em10?, laneLocalStateDigest? }
runtimeCoherence { classifierVersion, shapeClass, manualVersionRewriteDetected,
                   triggerImmutabilityClass, conclusion }
normalizationRulesDigest, objectInventoryDigest, schemaDescriptorDigest
```

### 13.2 Normalisasi dan digest

1. Ambil inventory dari `sqlite_master` untuk `type IN ('table','index','trigger','view')`, kecuali objek internal SQLite yang registry nyatakan excluded; jangan mengecualikan trigger/index applikasi.
2. Normalisasi whitespace SQL hanya untuk digest display/diagnostic; byte SQL asli tetap disimpan dalam evidence bila normalization berisiko menghilangkan semantic comment/quoting. Digest authoritative memakai canonical decomposition columns/constraint/trigger/index, bukan hanya string DDL.
3. Column ordering mengikuti ordinal schema, tetapi object ordering digest canonical lexicographic `(type,name,tbl_name)`.
4. Descriptor menyimpan effective collation dan type affinity untuk identity columns yang dipakai typed boundary union. Perbedaan `NOCASE`/`BINARY` adalah schema drift critical.
5. Migration chain menyatakan lane labels EM6/EM7/EM8/EM9/EM10 dan final expected baseline. Target preload boleh berbeda karena triggers disuppress selama load, tetapi target final harus sama dengan expected final schema digest.
6. Runtime coherence classifier harus cocok dengan runtime schema contract aktual: manual version rewriting, missing immutable trigger, trigger SQL bentuk salah, incoherent lane state, atau marker mismatch membuat descriptor `fail` dan boundary signing fail-closed.
7. Source descriptor, target preload descriptor bila ada, dan expected/target final descriptor adalah artifact role `schema-descriptor` yang content-addressed. Manifest menyimpan ketiga digest yang berlaku; verifier tidak menerima satu integer `schemaBefore/After` sebagai bukti.

### 13.3 Rekonsiliasi registry-schema

Partition/closure registry harus diverifikasi terhadap descriptor:

- setiap `rowIdentity.columns` ada pada table dengan collation/type yang diasumsikan;
- setiap closure edge merujuk table/column yang ada atau polymorphic resolver yang terdaftar;
- setiap temporal field ada dan non-nullability/null treatment cocok;
- typed boundary kind kompatibel dengan key type/schema;
- conservation fields numeric/exact-money ada;
- unknown table di registry atau missing table critical fail-closed.

Registry boleh memiliki logical resolver untuk polymorphic references yang bukan FK schema, tetapi resolver harus dinyatakan eksplisit; ia tidak boleh mengarang FK.

## 14. Production bridge requirement dan EM6 compatibility modes

### 14.1 Reporting bridge requirement

Untuk `environment=production`, artifact/validation berikut required:

```text
projection artifact content id
projection completeness digest
federated bridge validation digest
report-family coverage digest
crossing negative drill digest
selection partition counts/digests dalam reporting export evidence
```

Report-family coverage minimum: GL/trial balance, journal detail/running balance, income statement, balance sheet, cash flow/position, clearing aging, inventory valuation, kartu stok, piutang aging/open-items/detail, opname variance, audit/evidence export. Crossing report tanpa projection complete fail-closed; tidak silent truncate/fallback live-only.

Untuk `environment=fixture|rehearsal`, bridge evidence boleh absent hanya bila manifest menandai coverage absent sebagai tagged absent dan environment memang bukan production. Itu tidak pernah valid untuk production signing.

### 14.2 EM6 compatibility modes

Manifest/attestation menyimpan tepat satu mode:

| Mode | Environment | Makna | Acceptance |
|---|---|---|---|
| `fixture-legacy-em6` | fixture saja | development compatibility pada fixture kecil monolith/legacy atau streaming partial | tidak boleh dipakai rehearsal production-copy atau production signing |
| `rehearsal-legacy-em6` | rehearsal non-production | interface rehearsal sebelum WS-02 selesai; evidence harus completion finite dan diberi label non-production | tidak membuktikan production scale; productionReadiness false |
| `production-streaming-em6` | production wajib | EM6 streaming/chunked/resumable sesuai desain WS-02 | wajib untuk production closure attestation |

Production mode wajib memvalidasi algorithm `em6-legacy-canonical-json-sha256-v1`, manifest hash, chunk count, sequence continuity, chain continuity, uncompressed payload digest, immutable metadata DB, dan packaging chunks lengkap. Missing metadata pada mode incompatible fail-closed. Legacy compatibility tidak pernah silent fallback.

Urutan causal tidak berubah walau development lane paralel: pre-cutover manifest tidak menunggu EM6 output; post-cutover closure attestation menutup EM6/EM7 setelah conversion. Ini memungkinkan WS-03b/c disiapkan paralel tanpa menurunkan production acceptance.

## 15. Owner-decision gates wajib

Boundary manifest production tidak boleh signed sebelum setiap gate berikut mempunyai decision reference, decision digest, chosen option, artifact refs, dan witness transcript. Gate ini harus masuk owner decision packet/worksheet; dokumen ini mendefinisikan kontraknya tetapi tidak mengisi keputusan owner.

### ODG-COST-01 — inventory cost semantics

Pilih satu:

- **A — company-wide cost authority + per-location decomposition** (default teknis kompatibel HEAD). Baseline memakai company numerator/denominator exact dan location decomposition evidence.
- **B — per-location cost authority** sebagai semantic migration eksplisit. Wajib amendment write path, valuation, transfer, reversal, opname, reporting, dan migration equation terpisah sebelum implementation.

Tanpa keputusan: STOP. Implementer tidak boleh memilih berdasarkan convenience.

### ODG-RET-01 — returnable-sale lintas boundary

Pilih satu mode section 7.7: federated operational resolver, signed returnable capsule, owner max return age, atau full returnable copy dengan measurement/acceptance. Tanpa keputusan: return pre-`E0` fail-closed dan production NO-GO.

### ODG-OPN-01 — active opname straddling cutoff

Pilih satu:

- **A — close/cancel/reconcile semua active opname sebelum freeze** (preferred operational precondition);
- **B — signed per-session baseline pada `H0` plus delta/interim evidence**;
- **C — copy movement delta dan state yang diperlukan untuk reconstruct `H0`**;
- **D — quarantine migration/no-go** bila active straddler tidak dapat ditutup aman.

Tidak ada opsi memakai baseline `E0` untuk book qty `H0`.

### ODG-CASH-01 — cash session atomicity/stale open sessions

Pilih satu:

- **A — close/reconcile seluruh stale/open sessions sebelum freeze** (preferred);
- **B — copy full atomic cash-session group** sesuai closure registry;
- **C — session-grain signed baseline dengan decomposition per source type** plus owner acceptance atas loss detail operational;
- **D — quarantine migration/no-go**.

Selector partial berdasarkan tanggal saja invalid.

### ODG-FRD-01 — fraud scan coverage/federation

Pilih satu:

- **A — final complete scan-to-`H` sebelum seal** plus copy unresolved findings dan lineage;
- **B — archive tail unscanned quarantined** dengan owner acceptance tertulis dan post-cutover scan federation plan;
- **C — federated post-cutover scan equivalence** sebagai mode operasional utama, dengan fixture equivalence proof sebelum signing.

Checkpoint tidak boleh dimajukan tanpa mode yang sah.

### ODG-CLR-01 — clearing unresolved tail

Pilih satu:

- **A — settle/reconcile unresolved clearing tail sebelum freeze bila feasible**;
- **B — signed unresolved-lot baseline FIFO** (default correctness-compatible);
- **C — copy additional settlement evidence rows untuk live/open lots** sebagai supplement, bukan replacement baseline;
- **D — owner exception/quarantine untuk anomalous lots** seperti credit excess atau unmatched settlement besar.

Net saldo saja invalid. Direct sale lineage tidak boleh diklaim karena schema tidak membuktikannya.

Setiap gate harus direpresentasikan dalam `ownerDecisionRefs[]` manifest. Owner packet boleh menambah keputusan operasional lain, tetapi tidak boleh mengosongkan enam gate ini untuk production.

## 16. Extensions, artifact governance, scale/memory

### 16.1 Extensions

`extensions` hanya additive non-critical dengan aturan:

1. key harus namespaced `x.<workstream>.<name>`;
2. maksimum 32 entries dan total canonical bytes maksimum 64 KiB;
3. extension tidak boleh memengaruhi classification, equations, trust, signing, acceptance, atau environment;
4. extension yang membuat semantic claim harus merujuk artifact content id, bukan prose informal;
5. production verifier menolak unknown critical-looking extension atau extension mengubah arti critical field;
6. registry criticality harus menyatakan extension mana yang diizinkan production.

`locatorHint` diagnostic tidak digunakan untuk identity, tidak dinormalisasi lintas case/platform, dan tidak boleh menjadi satu-satunya linkage. Artifact redundancy/custody class wajib untuk archive, chunks EM6, trust evidence, baseline output, dan projection.

### 16.2 Scale/memory/resume controls

WS-03b/c mewarisi kontrol WS-03d/e:

- heap implementation target `--max-old-space-size=512` atau lebih ketat kecuali rehearsal evidence dan owner menetapkan budget lain;
- tidak ada `.all()` tak terbatas pada fact tables;
- tidak ada `Map`/`Set` seluruh rows/keys fact tables di memory;
- digest/canonical hash streaming;
- metrics RSS/heap/external/arrayBuffers per phase selection, closure, baseline, verification, signing, post-cutover attestation;
- kill/resume drill mid-partition, mid-baseline, mid-verify, mid-signing preparation;
- preflight disk memakai formula archive/snapshot + target peak + WAL + workspace + evidence + attachment copy + safety margin.

Scale control digest wajib masuk validation manifest. Fixture kecil tidak cukup untuk klaim production.

## 17. Negative tests wajib amended

Minimum test matrix implementasi:

1. valid production manifest + post-cutover attestation pass end-to-end pada fixture lengkap;
2. byte tamper archive/chunk/baseline/projection/policy/trust artifact fail;
3. false semantic claim atau count/digest tidak cocok fail;
4. missing critical field/unknown schema/registry/canonicalization/version fail;
5. wrong environment atau rehearsal-as-production fail;
6. artifact role salah/missing atau basename collision fail;
7. wrong/untrusted/unwitnessed fingerprint/key epoch, overlapping active epoch, epoch reuse, compromised key, rotation tanpa witness fail;
8. signature valid atas payload berbeda fail;
9. partition overlap/gap/highwater/membership/mutable-refresh/snapshot mismatch fail;
10. TEXT non-monotonic key, composite key, null component, `NOCASE` logical duplicate, hidden rowid ambiguity fail sesuai kontrak;
11. malformed `not-a-date`, `1970`, `9999`, exact-`E0`, one second before/after, postdated, backdated oracle pass/fail sesuai kontrak;
12. Asia/Jakarta local midnight compile benar pada host timezone non-Jakarta; explicit non-midnight production fail;
13. baseline qty/value/GL/clearing/receivable/cash/opname mismatch fail;
14. rounded moving-average baseline divergence setelah 1/100 post-cutover movements fail;
15. exception critical tanpa economic approval menolak signing;
16. fraud rolling 30-day pattern pre/post cutoff tidak equivalent fail; checkpoint dimajukan tanpa scan coverage fail;
17. archive write/open mutation/sidecar creation fail;
18. concurrent writer selama freeze menghasilkan fencing/reconciliation failure;
19. archive row outside typed boundary universe fail;
20. EM6 metadata missing/unknown/chunk hilang/sequence discontinuity/chain discontinuity fail closed sesuai mode;
21. EM7 report hash mismatch fail;
22. crossing report tanpa projection complete fail-closed, tidak silent truncate;
23. two competing signed manifests/forked chain fail pending owner rollback attestation;
24. clone rollback setelah first post-cutover write tidak diterima sebagai continuation otomatis;
25. rollback/quarantine policy artifact missing/digest mismatch/tampered fail;
26. same `user_version` dengan DDL/trigger/index/collation drift fail;
27. registry hash pada boundary manifest vs `_cf_session` vs projection mismatch fail;
28. physically copied `BASELINE_EFFECT`/`REFERENCE_COPY` dihitung ulang sebagai hot exact activity fail;
29. potential returnable sale pre-`E0` tanpa resolution artifact fail-closed;
30. memory/fault injection mid-partition/mid-baseline/mid-verify/mid-signing tidak menghasilkan artifact yang tampak valid;
31. key/idempotency registry hilang/mismatch atau integer/business key archive-only direuse fail;
32. closure tail measurement hilang/tampered/parameter `E0-H` salah untuk production signing fail;
33. bundle/composite legacy movement shape yang unsupported runtime tetapi evidence historis tidak boleh membuat baseline/return closure salah atau silently quarantined noncritical.

## 18. Acceptance criteria design-to-implementation

WS-03b/c implementation hanya boleh dianggap siap rehearsal bila:

- semua schema/version labels di atas diimplementasikan persis atau amendment tertulis owner ada;
- canonical partition/closure registry v1 machine-checkable dipakai dan hash-sama oleh boundary, copy-forward session, dan projection bridge;
- typed boundary universe dan freeze reconciliation membuktikan archive rows == declared universe;
- key/idempotency registry membuktikan tidak ada reuse/collision surface yang hilang lintas archive/exact;
- closure tail measurement production/rehearsal lengkap, witnessed, dan terhubung ke owner decision/quarantine;
- timezone/cutoff compiler golden vectors pass independent of host timezone;
- canonicalization golden vectors pass lintas generator/verifier;
- owner decision gates ODG-COST/RET/OPN/CASH/FRD/CLR lengkap, witnessed, dan content-bound;
- baseline inventory/accounting/clearing/receivable/cash/opname reconcile terhadap archive oracle dan continuation oracle;
- fraud closure scan coverage/equivalence proof pass;
- zero unresolved critical quarantine/exception;
- independent verifier recompute sebelum verify signature;
- trust bundle/key epoch/witness/custody validation pass dari external input;
- archive read-only drill zero byte mutation;
- rollback/incarnation/fork negative drills pass;
- production bridge/projection evidence complete untuk production mode;
- EM6 compatibility mode valid; production memakai streaming evidence valid;
- negative tests seluruhnya red-to-green;
- rehearsal copy produksi selesai dengan measurement tail closure dan scale/memory evidence;
- `npm run verify` PASS pada HEAD implementation.

Design ini tetap NO-GO untuk production sampai lane implementation, rehearsal copy produksi, owner custody/witness, owner decision gates lengkap, dan runbook final pass.
