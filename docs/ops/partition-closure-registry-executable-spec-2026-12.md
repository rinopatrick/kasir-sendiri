# Executable specification: partition/closure registry WS-03b/c — 2026-12

Tanggal: 2026-12
Lane: `x/plan-partition-registry-executable-spec`
Status: **specification-only; implementation freeze tetap tertutup; bukan owner approval; bukan implementation-ready verdict; bukan production GO**

Dokumen ini menurunkan registry WS-03b/c menjadi kontrak yang dapat dieksekusi oleh implementation lane berikutnya. Ia **bukan implementation**, bukan schema/semantics amendment baru, dan bukan semantic authority kedua. Authority lintas-desain tetap `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`; authority internal WS-03b/c tetap `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md`; binding turunan WS-03d tetap `docs/ops/copy-forward-engine-design-2026-12.md` section 20/21. Bila dokumen ini bertentangan dengan dokumen-dokumen itu, dokumen ini kalah dan lane harus STOP untuk amendment, bukan menafsirkan sendiri.

## 0. Scope, non-goals, dan cara membaca

### 0.1 Scope

Specification ini mencakup tepat satu artifact semantic authority:

```text
artifactSchema = archive-cutoff-partition-closure-registry.v1
registryVersion = 1
partitionEnumVersion = CF-PARTITION-ENUM-V1
selectionAlgorithmVersion = archive-cutoff-partition-v1
canonicalizationSuiteVersion = archive-cutoff-canonicalization-suite-v1
predicateDslVersion = archive-cutoff-selector-dsl-v1
```

Ia mendefinisikan:

1. schema logical, versioning, canonical bytes, ordering, validation cardinality;
2. typed boundary references `E0`, `B0`, `P0`, `H`;
3. table selector DSL dan predicate semantics;
4. atomic closure groups, closure fixpoint, resolver references;
5. precedence dan conflict resolution;
6. fail-closed validation terhadap schema descriptor/snapshot/matrix;
7. baseline membership oracle rows dan fixture algebra;
8. unknown table/field/type/value behavior;
9. hash equality terhadap `copyforward-selection-matrix.v1` dan manifest lintas lane;
10. temporal rules per entity;
11. conservation invariants;
12. archive-only complement sufficiency;
13. negative tests dan golden fixture vectors.

### 0.2 Non-goals

Dokumen ini tidak:

- membuka freeze implementation;
- mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`;
- memilih owner gates XG/ODG atau numeric thresholds;
- memutuskan strategi returnable-sale, opname, cash, fraud, clearing, cost semantics, session/pairing, backup epochs, artifact root, retention, freeze budget, allocator ownership, future/postdated policy, federated ratification, exact DB mutation migration, CAS/backup posture, UI labels, signing custody, atau production GO;
- mengimplementasikan copy planner/executor WS-03d, reporting bridge WS-03e, EM6/EM7, baseline derivation ekonomi, atau runtime allocator;
- mengklaim registry existing sudah implementation-ready.

### 0.3 Rule pembacaan normatif

Kata **wajib**, **dilarang**, **fail-closed**, dan **STOP** bersifat normatif. Fail-closed berarti validator/oracle berhenti dengan machine-readable reason, tidak memakai heuristic, tidak silent skip, tidak silent coercion, tidak memberi label pass manual, dan tidak menghasilkan artifact yang tampak valid.

Dalam dokumen ini:

- `E0` adalah economic/business-effect cutoff instant UTC integer microseconds. Exact-at-`E0` inclusive berada di sisi exact/copy-forward.
- `E0Utc` adalah spelling field serialized UTC untuk nilai yang sama dalam schema WS-03b/c.
- `T0econUtc` hanya wire/provenance alias federated-v2 yang byte/value-equal terhadap `E0`; ia bukan cutoff kedua dan tidak dipakai dalam registry.
- `T0`/`T0Utc` adalah legacy spelling terlarang dalam artifact/prose baru kecuali saat menyebut compatibility literal historis.
- `B0` adalah business-date ordinal pada `businessTimezone`; production default `Asia/Jakarta`.
- `P0` adalah vector typed boundary per table `{P0_T}` untuk input yang benar-benar menurunkan signed baseline artifact.
- `H` adalah vector typed boundary per table `{H_T}` pada frozen snapshot `S_final`.
- `H.utc` hanya observational timestamp dan tidak pernah dibandingkan dengan business/effect time.
- Highwater domain seperti opname `H0`, fraud checkpoint highwater, dan movement ordinal highwater bukan freeze boundary `H`.

Comparison matrix wajib:

| Comparison | Legal? | Rule |
|---|---:|---|
| business/effect instant vs `E0` | ya | sama domain economic time |
| date-only business date vs `B0` | ya | ordinal date menurut entity rule/timezone compiler; tidak dikonversi diam-diam menjadi UTC midnight |
| key/membership position vs `P0_T`/`H_T` table sama | ya | typed boundary sama |
| business timestamp vs `H.utc` | tidak | type/domain mismatch |
| timestamp vs `P0_T`/`H_T` | tidak | type mismatch |
| scalar integer global vs `P0`/`H` | tidak | keduanya typed vectors |

## 1. Normative inputs dan precedence

Precedence interpretation:

1. Owner decision tertulis dan program R2.
2. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` untuk vocabulary, artifact boundary, sequencing, gate routing.
3. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` amended v1.2 untuk WS-03b/c.
4. `docs/ops/copy-forward-engine-design-2026-12.md` section 20/21 untuk derived executable binding WS-03d.
5. `docs/ops/federated-reporting-bridge-design-2026-12.md` untuk consumer visibility/federation.
6. Specification ini hanya mengoperasionalisasikan butir 2–5 untuk registry; ia tidak mengalahkan butir 1–5.

Registry berikut adalah satu-satunya semantic authority closure/partition. `copyforward-selection-matrix.v1` adalah derived executable binding terhadap registry + schema descriptor + snapshot; ia bukan authority semantik kedua.

## 1A. R4/adversarial integration corrections — normative overlay

Section ini mengoreksi/membatasi seluruh dokumen. Bila ada prose lain yang lebih permisif, section ini menang.

### 1A.1 Authority boundary dan required reading

Spec ini hanya narrow partition/closure input untuk WS-03b/c. Artifact identity, ownership, producer/consumer precedence, dan cross-artifact registry authority didefer ke R4 cross-design artifact registry/amendment; dokumen ini **bukan** competing registry authority. Lane 27 adalah dispatch-candidate saja, hard owner-gated, bukan implementation authorization.

Required reading/STOP dependencies baru:

1. adversarial audit WS-03 terintegrasi (`docs/reviews/ws03-reconciliation-adversarial-2026-12.md` atau successor R4 resmi);
2. R4 cross-design artifact registry/amendment output resmi.

Pada branch ini output tersebut belum ada. Karena itu implementation lane wajib STOP sampai artifact itu tersedia dan terbaca. `P0` tidak executable sampai ADV-01 diselesaikan: harus ada objective ingestion/knowledge evidence independent dari baseline artifact yang dibuktikan. Oracle membership `P0` dalam spec ini hanya target contract, bukan evidence yang sudah cukup.

### 1A.2 Temporal wire dictionary v1 dan DSL operands

Canonical temporal wire object `archive-cutoff-temporal-wire.v1` wajib canonical JSON dengan fields exact:

| field | type | nullable | encoding |
|---|---|---:|---|
| `wireVersion` | integer `1` | no | JSON number |
| `environment` | `"fixture"`/`"rehearsal"`/`"production"` | no | exact enum |
| `businessTimezone` | IANA text | no | UTF-8 exact |
| `timezoneDatabaseVersion` | text | no | UTF-8 exact |
| `cutoffPolicyKind` | `"LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE"`/`"EXPLICIT_UTC"` | no | exact enum |
| `daysBeforeFreeze` | integer nonnegative | yes, required iff local policy | JSON integer |
| `explicitUtcMicros` | decimal int64 text | yes, required iff explicit policy | canonical decimal |
| `e0UtcMicros` | decimal int64 text | no | microseconds since Unix epoch UTC |
| `b0Ordinal` | decimal int64 text | no | days since 1970-01-01 ordinal |
| `localMidnightOffsetMinutes` | integer | no | signed minutes |
| `compilationDigest` | lowercase hex sha256 | no | hex |
| `ownerDecisionRef` | text | yes in fixture, forbidden null production | UTF-8 exact |

`e0UtcMicros` adalah instant integer microseconds; `b0Ordinal` adalah date ordinal, bukan instant. Date-only compare hanya ordinal terhadap `b0Ordinal`. Production default mewajibkan local midnight Asia/Jakarta; non-midnight production hanya owner amendment tertulis, otherwise STOP. Fixture/rehearsal boleh explicit UTC bila environment tag cocok. Golden vectors wajib untuk wire canonical bytes, digest, Jakarta midnight invariant, exact-at-`E0`, ±1 microsecond, date ordinal `B0`, non-midnight production reject, missing nullable production owner ref reject.

Selector AST ditambah operand symbolic exact:

```text
{"node":"BOUNDARY_TIME","boundary":"E0"}
{"node":"BOUNDARY_TIME","boundary":"B0"}
```

`COMPARE_TIME` tidak boleh memakai literal cutoff magic number sebagai pengganti symbolic operand pada registry production. Type `E0` = instant microsecond; type `B0` = date ordinal; mixing keduanya type error. ADV-04/ADV-16 tetap hard dependencies sepanjang audit/R4 belum meratifikasi entity-level date/non-midnight semantics.

### 1A.3 Resolver vocabulary block

Conflict `receivable_payment` versus `receivable_payment_document` dan lowercase versus uppercase resolver existence output **belum diselesaikan** pada source authority yang tersedia di branch ini. Canonical resolver dictionary R4/generated HEAD inventory wajib memutuskan satu wire spelling. Sampai itu ada, implementation STOP; jangan infer alias. Prose table minimum di section 3.6 bukan exhaustive authority: resolver seed wajib dibangkitkan dari generated HEAD/runtime inventory dan diverifikasi exhaustive terhadap audit/attachment/fraud/journal/reference surfaces.

### 1A.4 Typed boundary projection exact

Generic `PcBoundaryRef` adalah projection, bukan wire variant. Mapping exact:

| variant | projection |
|---|---|
| `INTEGER_HIGHWATER_V1` | `countInUniverse=countInUniverse`; `keyDigest=keyDigest`; `rowDigest=rowDigest`; `highwaterInteger` populated |
| `MEMBERSHIP_DIGEST_V1` | `membershipDigest` wire maps to generic `keyDigest`; row digest maps `rowDigest` |
| `TUPLE_MEMBERSHIP_DIGEST_V1` | tuple `membershipDigest` maps to generic `keyDigest`; null component rule wajib explicit |
| `MUTABLE_FULL_REFRESH_V1` | `rowCount` maps `countInUniverse`; `fullRowDigest` maps `rowDigest`; `keyMembershipDigest` maps `keyDigest`; `reconcileDigest` tetap terpisah |

Comparison schema exact: `boundary.keyColumns` harus equal ordered list `rowIdentity.columns[*].column`, bukan object equality. Collation/nullability divalidasi komponen-per-komponen terhadap `PcColumnRef`.

### 1A.5 Archive-only complement exact key algebra

Definisikan disjoint authoritative assignment sets per table: `K_U` universe at `H`, `K_E` exact activity, `K_B` baseline-effect represented/late, `K_R` reference copy, `K_A` archive-only detail, `K_Q` quarantined. Wajib:

```text
K_U = K_E ⊔ K_B ⊔ K_R ⊔ K_A ⊔ K_Q
K_A = K_U \ (K_E ∪ K_B ∪ K_R ∪ K_Q)
```

Misalkan `K_phys` physically copied keys dan `K_base_repr` keys represented in signed baseline. Baseline-represented tetapi physically uncopied **dilarang** masuk `K_A`; invariant wajib `(K_base_repr \ K_phys) ∩ K_A = ∅` dan lebih kuat `K_B ∩ K_A = ∅`. Complement proof exact harus membuktikan:

```text
K_complement = K_U \ (K_phys ∪ K_base_repr ∪ K_R ∪ K_Q)
K_complement == K_A
count(K_complement) == complement.sourceRowCount
canonicalKeyDigest(K_complement) == complement.canonicalKeyDigest
```

`K_ref_uncopied_evidence` hanya boleh muncul bila R4 artifact registry mendefinisikan evidence reference uncopied; otherwise reference wajib physically copied atau quarantine. Tiap table wajib `complementProofLevel` machine enum: `KEY_STREAM_REQUIRED` atau `COUNT_DIGEST_ONLY_ALLOWED`, plus report-family coverage list. Count/digest-only illegal bila ada report drill-down/as-of/fraud/audit/key reuse/consumer yang memerlukan row/key detail.

### 1A.6 ADV-08/ADV-19 blocks

ADV-08 baseline-proof lineage contradiction dan ADV-19 ordering families adalah hard STOP. Spec ini tidak memutuskan lineage proof ataupun ordering family alternatif. Jika R4 amendment resmi tersedia, amendment itu menggantikan overlay ini hanya untuk butir yang explicit diselesaikan.

### 1A.7 Baseline row digest formula self-contained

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

Ordering ascending canonical `tupleKeyBytes` atas identifying fields schema grain; nullable dimension memakai typed NULL, bukan omission. Domain ini terpisah dari archive row digest dan tidak boleh disubstitusi.

## 2. Canonical bytes dan encoding

### 2.1 Canonical JSON

Registry artifact adalah canonical JSON memakai `kasir-sendiri-canonical-json-sha256-v1`:

1. object keys sorted by UTF-16 code unit;
2. `undefined` dihilangkan; absent berbeda dari `null`;
3. array order signifikan dan harus mengikuti ordering rules dokumen ini;
4. bigint ditulis decimal string canonical tanpa leading zero; nol adalah `"0"`;
5. number finite shortest-round-trip; non-finite number fail-closed;
6. JSON string escaping exact; Unicode tidak dinormalisasi;
7. duplicate key pada input parser fail-closed;
8. tidak ada trailing newline pada canonical bytes artifact JSON tunggal;
9. artifact besar tidak boleh dimaterialisasi hanya untuk digest; streaming writer wajib byte-parity.

Canonical artifact bytes:

```text
registryCanonicalBytes = canonicalJson(registryObject)
registryPayloadSha256 = sha256(registryCanonicalBytes)
registryContentId = "sha256:" || lowercaseHex(registryPayloadSha256)
```

### 2.2 SQLite typed value encoding

Digest row/key memakai typed binary encoding berikut; ini bukan JSON encoding dan tidak boleh dicampur dengan semantic snapshot EM6:

```text
NULL     = 0x00
INTEGER  = 0x01 || int64 big-endian two's complement
REAL     = 0x02 || IEEE-754 binary64 big-endian canonical bits
TEXT     = 0x03 || u32be(byteLengthUtf8) || utf8 bytes tanpa normalization
BLOB     = 0x04 || u32be(byteLength) || raw bytes
```

Helper:

```text
u32be(n) = unsigned 32-bit big-endian(n)
u64be(n) = unsigned 64-bit big-endian(n)
lp32(x) = u32be(byteLength(x)) || x
text32(s) = lp32(utf8(s))
raw32(digest) = 32 byte binary digest, bukan hex ASCII
```

Rules:

1. REAL `NaN`, `+Infinity`, `-Infinity` fail-closed.
2. Negative zero fail-closed kecuali column registry eksplisit menyatakan numeric equivalence; normalisasi harus tercatat.
3. INTEGER valid hanya signed int64.
4. TEXT adalah UTF-8 byte identity exact; tidak ada NFC/NFKC/case folding/trimming.
5. Collation SQL tidak mengubah byte identity; logical uniqueness collation diverifikasi terpisah.
6. Boolean tidak diasumsikan; storage class nyata SQLite yang dipakai.
7. Unknown type, unsupported generated value, invalid UTF-8 access yang tidak byte-preserving, atau storage-class mismatch pada critical column adalah mismatch/quarantine, bukan coercion.

### 2.3 Typed JSON representation untuk values/keys

Ketika typed values harus muncul dalam JSON artifact, representation canonical adalah:

```text
PcTypedValue = {"t":"null"}
             | {"t":"integer","v":"decimal-int64"}
             | {"t":"real","bits":"16 lowercase hex IEEE754 bits"}
             | {"t":"text","hex":"lowercase hex UTF-8 bytes exact"}
             | {"t":"blob","hex":"lowercase hex raw bytes"}

PcKeyPart    = {"name":string,"value":PcTypedValue,"collation":string|null}
PcKey        = {"keyVersion":1,"parts":PcKeyPart[],"tupleHex":lowercase hex}
```

`tupleHex` adalah hex lowercase dari canonical tuple bytes:

```text
tupleKeyBytes = u32be(arity) || concat(typedValueEncoding(component))
```

Ordering key canonical adalah lexicographic ascending atas `tupleKeyBytes`, independent dari collation SQL dan host locale.

### 2.4 Row digest dan digest chain

Untuk table `T` dengan ordered columns `c1..cn` yang dinyatakan registry/schema descriptor:

```text
rowPreimage =
  "kasir-sendiri/archive-cutoff-row-digest/v1\0"
  || text32(T)
  || u32be(n)
  || concat(text32(columnName) || typedValueEncoding(columnValue))
rowDigest = sha256(rowPreimage)
```

Digest chain:

```text
absentDigest  = 0x00
presentDigest = 0x01 || raw32(digest)
chain0 = sha256(text32(domainLabel) || u32be(0))
chainN = sha256(chain(N-1) || u64be(N) || presentDigest(dN))
```

Set/boundary digest:

```text
leafDigest(domainLabel,payloadBytes) =
  sha256(text32(domainLabel) || lp32(payloadBytes))

boundaryKeyLeaf(T,keyBytes) =
  leafDigest("archive-cutoff-boundary-key-leaf/v1", text32(T) || lp32(keyBytes))
boundaryKeySetDigest(T) =
  orderedDigestChain("archive-cutoff-boundary-keys/v1", keyLeavesInCanonicalOrder)
boundaryRowSetDigest(T) =
  orderedDigestChain("archive-cutoff-boundary-rows/v1", rowDigestsInSameCanonicalKeyOrder)
```

Partition evidence leaf:

```text
partitionRowLeaf =
  sha256(text32("archive-cutoff-partition-row/v1")
         || text32(table)
         || lp32(canonicalRowKeyBytes)
         || text32(partitionClass)
         || raw32(rowDigest))
```

Aggregate digest per `(table,partitionClass)` adalah ordered digest chain atas leaves dalam canonical key order.

## 3. Registry artifact schema exact

### 3.1 Top-level object

Top-level object wajib tepat memuat critical fields berikut. Unknown critical field, missing critical field, duplicate key, wrong type, wrong enum, atau unknown version fail-closed.

```text
{
  "artifactSchema": "archive-cutoff-partition-closure-registry.v1",
  "registryVersion": 1,
  "partitionEnumVersion": "CF-PARTITION-ENUM-V1",
  "canonicalizationSuiteVersion": "archive-cutoff-canonicalization-suite-v1",
  "selectionAlgorithmVersion": "archive-cutoff-partition-v1",
  "predicateDslVersion": "archive-cutoff-selector-dsl-v1",
  "temporalCompilerVersion": "archive-cutoff-timezone-compiler-v1",
  "environmentModes": ["fixture","rehearsal","production"],
  "copyClasses": [
    "FULL_REFERENCE","BOUNDARY_CONFIG_REVIEW","SELECT_FACT",
    "SELECT_LINEAGE","DERIVED_REBUILD","NO_COPY_ARCHIVE_EVIDENCE",
    "NO_COPY_EPHEMERAL"
  ],
  "mutationClasses": ["immutable","append-only","mutable","derived","ephemeral"],
  "typedBoundaryKinds": [
    "INTEGER_HIGHWATER_V1","MEMBERSHIP_DIGEST_V1",
    "TUPLE_MEMBERSHIP_DIGEST_V1","MUTABLE_FULL_REFRESH_V1"
  ],
  "partitionClasses": [
    "EXACT_ACTIVITY_COPY","BASELINE_EFFECT","REFERENCE_COPY",
    "ARCHIVE_ONLY_DETAIL","REJECT_QUARANTINED"
  ],
  "partitionPrecedence": [
    "REJECT_QUARANTINED","EXACT_ACTIVITY_COPY","BASELINE_EFFECT",
    "REFERENCE_COPY","ARCHIVE_ONLY_DETAIL"
  ],
  "atomicClosureGroups": PcClosureGroup[],
  "polymorphicResolvers": PcResolver[],
  "temporalRules": PcTemporalRule[],
  "economicEffectRules": PcEffectRule[],
  "conservationAccounts": PcConservationAccount[],
  "tableEntries": PcTableEntry[],
  "extensions": object
}
```

Ordering arrays wajib deterministic:

- `atomicClosureGroups` sorted by `closureGroupId` UTF-16 ascending;
- `polymorphicResolvers` sorted by `resolverId`;
- `temporalRules` sorted by `temporalRuleId`;
- `economicEffectRules` sorted by `economicEffectRuleId`;
- `conservationAccounts` sorted by `conservationAccountId`;
- `tableEntries` sorted by `table` UTF-16 ascending;
- nested arrays di dalam entries sorted by canonical natural key yang disebut per field;
- duplicate IDs/names fail-closed.

`extensions` hanya additive non-critical: key namespaced `x.<workstream>.<name>`, maksimum 32 entries, total canonical bytes maksimum 64 KiB, tidak boleh memengaruhi classification/equations/trust/signing/acceptance/environment. Unknown critical-looking extension direject production verifier.

### 3.2 Versioning rules

Version baru wajib bila salah satu berubah:

- canonical bytes/ordering/encoding;
- predicate DSL node semantics;
- temporal semantics;
- partition enum, precedence, conflict resolution;
- row identity/boundary kind untuk table;
- closure group membership/edge semantics;
- resolver semantics;
- economic effect classification;
- conservation invariant;
- critical field shape/role;
- unknown-value/error behavior;
- hash equality/binding rules.

Minor additive hanya boleh menambah non-critical extension atau positive/negative fixture refs yang tidak mengubah semantics. Consumer v1 boleh reject minor unknown. Tidak ada silent alias atau in-place semantic rewrite.

### 3.3 Common object types

```text
PcColumnRef = {
  "column": string,
  "storageType": "integer"|"real"|"text"|"blob"|"null"|"any-sqlite-storage",
  "declaredType": string,
  "collation": string|null,
  "nullable": boolean,
  "nullRule": "NULL_FORBIDDEN"|"NULL_IGNORES"|"NULL_QUARANTINE"|"NULL_TYPED_COMPONENT"|"EVENT_SCOPE_ONLY"
}

PcRowIdentity = {
  "kind": "integer-primary-key"|"text-primary-key"|"composite-key"|"explicit-rowid"|"logical-key",
  "columns": PcColumnRef[],       -- ordered key component order
  "logicalUniquenessRule": string,
  "hiddenRowidAllowed": boolean
}

PcBoundaryRef = {
  "table": string,
  "boundaryKind": "INTEGER_HIGHWATER_V1"|"MEMBERSHIP_DIGEST_V1"|"TUPLE_MEMBERSHIP_DIGEST_V1"|"MUTABLE_FULL_REFRESH_V1",
  "boundaryRole": "P0"|"H",
  "keyColumns": string[],
  "ordering": "canonical-key-v1",
  "countInUniverse": decimal-nonnegative-integer-string|null,
  "keyDigest": hex-sha256|null,
  "rowDigest": hex-sha256|null,
  "highwaterInteger": decimal-int64-string|null,
  "reconcileDigest": hex-sha256|null,
  "boundaryArtifactRef": string|null
}
```

Saat registry artifact ditulis sebelum snapshot nyata, fields measurement dalam `PcBoundaryRef` boleh `null`; validator production-shaped seal wajib menolak null. Role/kind/keyColumns tidak boleh null.

### 3.4 `PcTableEntry`

Setiap user table pada schema descriptor wajib punya tepat satu entry. Entry selective dan non-selective memakai shape sama; fields yang tidak applicable memakai explicit empty array/string `"none"`/`null`, tidak dihilangkan.

```text
PcTableEntry = {
  "table": string,
  "copyClass": copyClass,
  "rowIdentity": PcRowIdentity,
  "ingestionBoundaryKind": typedBoundaryKind,
  "temporalRuleRef": string,                  -- id in temporalRules or "none"
  "mutationClass": mutationClass,
  "openStatePredicate": PcPredicate|"none",
  "atomicClosureGroup": string,               -- closureGroupId or "none"
  "closureEdges": PcClosureEdge[],            -- sorted by edgeId
  "polymorphicResolverRefs": string[],        -- sorted resolverIds
  "economicEffectRule": string,               -- id in economicEffectRules or "none"
  "copySeedRules": PcPredicate[],             -- sorted by predicateDigest
  "reportingOwnerRule": "archive"|"exact"|"crossing"|"none",
  "conservationAccount": string,              -- id or "none"
  "quarantineBehavior": {
    "criticality": "critical"|"noncritical"|"none",
    "behavior": "fail"|"owner-resolution-required"|"derived-ignore"|"not-applicable"
  },
  "partitionPriorityTieBreaker": integer,
  "archiveOnlyRationale": string,
  "positiveFixtureId": string,
  "negativeFixtureId": string,
  "entryExtensions": object
}
```

`partitionPriorityTieBreaker` adalah integer deterministic untuk ordering evidence/rule evaluation pada partition yang sama. Ia **tidak** mengubah global partition precedence dan tidak boleh menurunkan economic effect menjadi reference. Duplicate/absent integer pada selective entries fail-closed.

### 3.5 `PcClosureEdge`

```text
PcClosureEdge = {
  "edgeId": string,
  "edgeKind": "parent"|"child"|"reverse"|"polymorphic"|"reversal"|"self"|"logical",
  "fromTable": string,
  "fromColumns": string[],
  "targetKind": "entity-table"|"polymorphic-resolver"|"logical-artifact"|"derived-state",
  "targetTable": string|null,
  "targetColumns": string[],
  "resolverRef": string|null,
  "direction": "forward"|"reverse"|"recursive-forward"|"recursive-reverse"|"bidirectional-group",
  "nullablePolicy": "NULL_IGNORES"|"NULL_QUARANTINE"|"REQUIRED",
  "cardinality": "one"|"many"|"recursive-many",
  "completionRule": "pull-target"|"pull-source"|"complete-siblings"|"complete-group"|"evidence-only",
  "criticality": "critical"|"noncritical",
  "evidence": string
}
```

Closure edge yang merujuk table/column tidak ada, resolver tidak terdaftar, atau direction/completion ambiguous adalah registry invalid. FK-only closure tidak cukup untuk polymorphic references.

### 3.6 `PcResolver`

```text
PcResolver = {
  "resolverId": string,
  "referenceType": string,
  "storageSurfaces": string[],
  "targetKind": "ENTITY_ROW"|"DERIVED_OR_LOGICAL"|"NON_ENTITY_EVENT"|"EXTERNAL_ARTIFACT"|"UNKNOWN_FORBIDDEN",
  "targetTable": string|null,
  "targetKeyColumns": string[],
  "idType": "integer"|"text"|"composite"|"logical"|"none",
  "collation": string|null,
  "nullObjectIdPolicy": "FORBIDDEN"|"EVENT_SCOPE"|"QUARANTINE",
  "copyEligibility": "eligible"|"evidence-only"|"archive-only"|"forbidden",
  "reverseClosureEdge": string|null,
  "canonicalizationRule": string,
  "resolverRuleDigest": hex-sha256|null
}
```

Canonical object id rules: TEXT byte-exact; no trim/case-fold/Unicode normalization. Integer target canonical decimal ASCII tanpa plus/leading zero dalam int64. Composite/logical id memakai `PcKey`. Numeric-looking TEXT untuk TEXT PK tetap TEXT. Ambiguity `"001"` vs integer `1` quarantine kecuali registry eksplisit legacy alias. Resolver existence output exact: `SELECTED|ARCHIVE_ONLY|MISSING|AMBIGUOUS|NON_ENTITY|QUARANTINED`.

Minimum resolver seed wajib mencakup mapping berikut, plus inventory generated HEAD yang lebih lengkap pada implementation:

| reference type | canonical target |
|---|---|
| `sale_document` | `sale_documents.ref_id` |
| `payment_allocation` | `payment_allocations.id` + parent sale |
| `movement` | `movements.id` |
| `sales_return_document` | `sales_return_documents.id` |
| `cash_session` | `cash_sessions.id` |
| `audit_event` | `audit_events.id` |
| `journal` / `accounting_journal_entry` | `accounting_journal_entries.id` |
| `receivable_document` | `receivable_documents.id` |
| `receivable_payment_document` | `receivable_payment_documents.id` |
| `fraud_finding` | `fraud_findings.id` |
| `fraud_policy_version` | `fraud_policy_versions.id` |
| `customer` | `customers.id` |
| `attachment` / `transaction_attachment` | `attachments.id` |

Unknown reference type atau known type tanpa resolver fail-closed.

### 3.7 `PcEffectRule`

`economicEffectRules[]` memuat declarative economic-effect rules; registry tidak menyimpan formula SQL atau imperative code. Object exact:

```text
PcEffectRule = {
  "economicEffectRuleId": string,
  "domain": "inventory"|"gl"|"clearing"|"receivable"|"cash"|"opname"|"none",
  "effectOperation":
    "inventory-movement-effect-v1"|"gl-journal-line-effect-v1"|
    "clearing-fifo-lot-effect-v1"|"receivable-outstanding-effect-v1"|
    "cash-drawer-effect-v1"|"opname-delta-effect-v1"|"none",
  "inputTables": string[],               -- sorted
  "inputColumns": string[],              -- sorted qualified "table.column"
  "grainColumns": string[],              -- sorted qualified columns or logical grain labels
  "nullDimensionPolicy": "typed-null"|"forbidden"|"event-scope-only"|"not-applicable",
  "economicallyMaterial": "always"|"conditional"|"never",
  "materialityPredicate": PcPredicate|"none",
  "applicationTiming": "baseline-grain"|"post-baseline-adjustment"|"reference-only"|"not-applicable",
  "reversalRule": {
    "kind": "none"|"explicit-row-linkage"|"inverse-effect"|"recursive",
    "linkageEdges": string[]             -- sorted closure edge ids
  },
  "exactMeasureColumns": string[],       -- sorted qualified exact integer/minor/scaled columns
  "effectDigestDomain": string,
  "notes": string
}
```

Validation rules:

1. `effectOperation="none"` hanya legal dengan `domain="none"`, `economicallyMaterial="never"`, dan `applicationTiming` bukan `baseline-grain`/`post-baseline-adjustment`.
2. Rule economically material wajib punya grain columns, exact measure columns, dan effect operation non-none.
3. `conditional` wajib punya `materialityPredicate`; `always`/`never` harus `"none"`.
4. Unknown input table/column, measure column bukan exact integer representation, atau grain yang menghilangkan dimensional null distinctions fail-closed.
5. Reversal inference dari sign/timestamp/notes dilarang; reversal harus explicit linkage/inverse/recursive sesuai object.
6. Rule ini menentukan materially relevant effect classification dan input conservation; ia tidak menentukan apakah row physically copied. Physical copy ditentukan closure/seed/partition.

Minimum seed rules wajib mencakup inventory movement effects, GL dimensional journal-line effects, clearing FIFO lot effects, receivable outstanding effects, cash drawer effects, opname delta effects, dan `none` untuk lineage/reference rows. Nilai per table yang tepat dibangkitkan dari domain invariant/effect algebra authority pada implementation lane; bila authority itu belum cukup untuk memutuskan materialitas satu selective table, lane implementation STOP, bukan menebak.

### 3.8 `PcConservationAccount`

`conservationAccounts[]` mendeklarasikan account invariant yang harus dibuktikan verifier. Object exact:

```text
PcConservationAccount = {
  "conservationAccountId": string,
  "domain": "universal"|"inventory"|"gl"|"clearing"|"receivable"|"cash"|"opname"|"fraud",
  "grainColumns": string[],              -- sorted qualified/logical grain labels
  "inputEffectRuleRefs": string[],       -- sorted economicEffectRuleIds or empty
  "sourceTables": string[],              -- sorted
  "measureColumns": string[],            -- sorted qualified exact measure columns or empty
  "equationRefs": string[],              -- sorted stable spec equation identifiers
  "requiredProofs": string[],            -- sorted stable proof identifiers
  "failureBehavior": "critical-stop"|"critical-quarantine"|"owner-resolution-required",
  "notes": string
}
```

Stable `equationRefs` minimum:

```text
UNIVERSAL-PARTITION-COMPLETENESS-V1
UNIVERSAL-PARTITION-DISJOINTNESS-V1
INVENTORY-LOCATION-COMPANY-V1
INVENTORY-CONTINUATION-EXACTLY-ONCE-V1
GL-DIMENSIONAL-CONSERVATION-V1
CLEARING-FIFO-LOT-CONSERVATION-V1
RECEIVABLE-OUTSTANDING-DERIVATION-V1
CASH-DRAWER-EXPECTED-V1
OPNAME-H0-DELTA-CONSERVATION-V1
FRAUD-SCAN-COVERAGE-V1
ARCHIVE-COMPLEMENT-SET-DIFFERENCE-V1
```

Equation refs tidak boleh dipakai untuk equation custom yang tidak ada dalam spec/amendment. Proof identifiers minimum meliputi `ROW_COUNT`, `KEY_DIGEST`, `ROW_DIGEST`, `ORACLE_ROWS`, `EFFECT_ROWS`, `GROUP_COMPLETION`, `COMPLEMENT_STREAM`, dan `MEASUREMENT_ARTIFACT`. Missing proof atau equation mismatch fail sesuai `failureBehavior`; production-shaped seal memperlakukan semua critical account mismatch sebagai STOP.

## 4. Table inventory dan copy class contract

### 4.1 Inventory exhaustive

Registry wajib cover seluruh user tables pada schema descriptor. Pada HEAD base dokumen sumber terdapat 111 user tables dalam tujuh copy class berikut.

`FULL_REFERENCE`:

```text
installation_identity, locations, items, customer_types, customer_tiers,
customers, customer_contact_persons, customer_credit_global_policy,
customer_credit_policies, customer_credit_tier_policies, customer_merge_plans,
customer_merge_members, payment_channels, banks, accounting_accounts,
accounting_counterparties, accounting_posting_rule_sets,
accounting_posting_rule_lines, accounting_channel_custody_versions,
auth_roles, auth_users, auth_devices, auth_user_roles, auth_role_permissions,
auth_user_permission_overrides, auth_user_location_scopes, auth_config,
auth_policy_rules, auth_device_enrollments, auth_login_throttle,
receivable_reminder_configs, receivable_reminder_recipients,
receivable_reminder_recipient_locations, document_ref_sequences,
inventory_document_sequences, accounting_journal_sequences
```

`BOUNDARY_CONFIG_REVIEW`:

```text
backup_copy_destinations, backup_catalog_configs, backup_scheduler_state,
backup_key_epochs
```

`SELECT_FACT`:

```text
accounting_drawer_variance_decisions, accounting_journal_entries,
accounting_journal_lines, accounting_opening_balance_batches,
accounting_opening_balance_lines, accounting_settlement_evidence, approvals,
cash_sessions, inventory_adjustment_reversals, inventory_adjustments,
movements, payment_allocations, posting_requests,
receivable_document_cancellations, receivable_documents,
receivable_payment_allocations, receivable_payment_documents,
receivable_payment_tenders, refund_allocations, refund_repayment_claims,
sale_documents, sales_return_documents, sales_return_lines,
sales_return_reversals, stock_opname_count_observations,
stock_opname_interim_movements, stock_opname_lines, stock_opname_sessions,
fraud_sale_line_evidence, fraud_sale_payment_evidence
```

`SELECT_LINEAGE`:

```text
attachment_blobs, attachment_events, attachment_links, attachments,
audit_events, customer_credit_evaluations, customer_manual_hold_events,
fraud_finding_reviews, fraud_finding_reviews_quarantine,
fraud_finding_sources, fraud_findings, fraud_policy_active,
fraud_policy_versions, fraud_scan_runs, receivable_followups,
receivable_reminder_deliveries, receivable_reminder_outbox_items,
receivable_reminder_runs, receivable_reminder_snoozes
```

`DERIVED_REBUILD`:

```text
stock_balance_projection, receivable_outstanding_projection, fraud_checkpoints
```

`NO_COPY_ARCHIVE_EVIDENCE`:

```text
backup_catalog_anchors, backup_copies, backup_copy_packages,
backup_custody_events, backup_inventory, backup_key_custody_attestations,
backup_payload_protection, backup_protected_verifications,
backup_restore_drill_runs, backup_scheduler_runs, backup_staleness_events,
backup_verifications, continuity_markers, first_trusted_device_ceremonies,
restore_continuity_states, restore_incarnations, restore_security_evidence
```

`NO_COPY_EPHEMERAL`:

```text
auth_sessions, receivable_reminder_pairing_codes
```

Unknown/new table pada schema descriptor tanpa registry entry fail-closed. Registry entry untuk table yang tidak ada pada schema descriptor fail-closed. Count inventory per class wajib direcompute dari schema, bukan dipercaya dari prose.

### 4.2 Partitioning mode per copy class

Completeness invariant partition lima-kelas authoritative berlaku penuh untuk `SELECT_FACT` dan `SELECT_LINEAGE` (49 selective tables). Untuk copy classes lain, registry wajib menyatakan treatment exact berikut:

| Copy class | Migration/copy treatment | Partition/evidence treatment |
|---|---|---|
| `FULL_REFERENCE` | seluruh rows pada `H_T` direconcile full dan physically copied bila validation pass | copied rows diberi manifest partition `REFERENCE_COPY`; rows bukan economic activity; failure mutable/full-refresh => copy invalid |
| `BOUNDARY_CONFIG_REVIEW` | hanya rows active/non-retired yang disetujui owner/operator decision artifact yang valid | copied rows `REFERENCE_COPY`; rows tidak copied bukan economic facts dan harus masuk config-review evidence, bukan silent archive |
| `SELECT_FACT` / `SELECT_LINEAGE` | selective closure/copy | partition oracle lima-kelas authoritative |
| `DERIVED_REBUILD` | tidak copy sebagai authority; rebuild deterministic baseline-aware | source rows bukan migration facts; tidak masuk partition completeness selective, tetapi row/count/digest source menjadi oracle comparison evidence |
| `NO_COPY_ARCHIVE_EVIDENCE` | tidak copy; evidence archive/continuity saja | tidak masuk partition completeness selective; terminal archive hash/continuity evidence wajib, bukan row manifest economic |
| `NO_COPY_EPHEMERAL` | tidak copy default | tidak masuk partition completeness selective; exclusion evidence wajib; continuity live secret dilarang tanpa owner exception |

Treatment ini tidak menambah enum baru dan tidak mengubah completeness invariant selective. Ia mencegah derived/no-copy rows disalahartikan sebagai economic `ARCHIVE_ONLY_DETAIL`.

## 5. Typed boundary references

### 5.1 Boundary union exact

Setiap table memiliki tepat satu boundary descriptor typed untuk peran `H`; table yang menjadi input baseline juga punya descriptor untuk peran `P0`.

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

Rules:

1. `INTEGER_HIGHWATER` hanya untuk table yang registry nyatakan append-only integer-key berdasarkan schema/trigger/domain invariant; digest tetap wajib.
2. TEXT keys tidak pernah monotonic; gunakan `MEMBERSHIP_DIGEST`.
3. Composite keys memakai `TUPLE_MEMBERSHIP_DIGEST`.
4. Mutable master/current-state memakai `MUTABLE_FULL_REFRESH`; final freeze full reconcile, bukan delta-only.
5. Hidden rowid dilarang sebagai logical identity kecuali registry eksplisit dan schema descriptor membuktikan tidak ada stable integer primary key.
6. Rows di luar typed universe adalah `UNDECLARED_ARCHIVE_ROW` dan freeze reconciliation fail.
7. `P0_T` dan `H_T` dapat kebetulan sama pada freeze quiet, tetapi role/label tidak boleh disamakan.

### 5.2 Boundary binding validation

Validator wajib membuktikan untuk setiap table:

```text
registry.tableEntries[T].rowIdentity.columns
  == boundary[T].keyColumns
registry.tableEntries[T].ingestionBoundaryKind
  == boundary[T].boundaryKind
boundary[T].ordering == "canonical-key-v1"
boundary[T].countInUniverse == independentCount(S,T)
boundary[T].keyDigest == independentBoundaryKeySetDigest(S,T)
boundary[T].rowDigest == independentBoundaryRowSetDigest(S,T)
```

Untuk `P0`, independent count/digest dihitung pada input baseline yang benar-benar menurunkan signed baseline artifact. Untuk `H`, pada `S_final`. Snapshot identity, installation, database instance, schema descriptor, environment, timezone compiler, registry content id, canonicalization suite, dan partition enum version harus sama di seluruh artifact yang dibinding.

## 6. Temporal canon dan temporal rules per entity

### 6.1 Compiler contract

Timezone/cutoff compiler adalah deterministic pure function:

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
  B0
  localMidnightOffsetMinutes
  compilationDigest
  compatibilityNotes[]
  temporalRuleBindingsDigest
```

Production default hanya `LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE`; `EXPLICIT_UTC` hanya fixture/rehearsal kecuali owner temporal amendment tertulis. Compiler dilarang memakai host timezone, host locale, floating arithmetic, atau parsing implementation-dependent. Date-only valid karena ordinal date dibandingkan terhadap `B0` menurut entity rule, bukan karena konversi implicit ke UTC midnight.

### 6.2 Canonical time grammar

Datetime operational harus ISO-8601 calendar datetime `YYYY-MM-DD[T ]HH:MM:SS` dengan fractional seconds 0–6 digit opsional dan zona `Z` atau offset `±HH:MM`. Datetime tanpa zona invalid kecuali kolom date-only. Date-only fields adalah `YYYY-MM-DD` dan dibandingkan sebagai business-date ordinal. Canonical instant adalah integer microseconds since Unix epoch UTC. Original string tetap byte-identical; canonical instant hanya comparison/classification.

Dilarang: trimming, timezone inference, Unicode normalization, corrective parsing, mixed grammar dalam satu column, atau silent correction. Malformed/impossible/missing critical time menghasilkan `UNRESOLVED_MALFORMED_TIME`/quarantine sesuai criticality. Future/postdated valid tidak dikoreksi; entity policy menentukan `POSTDATED_ACCEPTED` atau quarantine.

### 6.3 Temporal rule object

```text
PcTemporalRule = {
  "temporalRuleId": string,
  "businessTimeKind": "instant"|"date-only"|"interval"|"inherited"|"none",
  "businessTimeColumns": string[],
  "intervalStartColumn": string|null,
  "intervalEndColumn": string|null,
  "ingestionEvidenceColumns": string[],
  "inheritsFrom": { "table": string, "keyColumns": string[] }|null,
  "exactAtE0": "exact-side-inclusive"|"not-applicable",
  "dateOnlyComparison": "B0-ordinal"|"not-applicable",
  "postdatedPolicy": "accepted"|"quarantine"|"owner-policy-required"|"not-applicable",
  "malformedPolicy": "quarantine"|"critical-quarantine"|"not-applicable",
  "notes": string
}
```

### 6.4 Temporal matrix per selective table

Matrix berikut adalah binding minimum yang harus di-encode sebagai `temporalRules` dan dirujuk table entries. Ia tidak boleh diganti heuristic runtime.

| Table | business/effect time | ingestion/membership evidence | Semantics wajib |
|---|---|---|---|
| `accounting_drawer_variance_decisions` | `created_at` | membership + cash/session linkage | lifecycle mutable; active state at `H` dapat menarik row lama |
| `accounting_journal_entries` | `document_date` date/business date | `posted_at` + membership | reversal/correction recursive; `document_date` dibandingkan `B0` ordinal |
| `accounting_journal_lines` | inherited parent journal `document_date` | parent `posted_at` + composite key membership | tidak ada independent hot seed; lines selalu complete per journal |
| `accounting_opening_balance_batches` | `created_at` plus lifecycle `updated_at` | membership | batch lines/journal/idempotency closure |
| `accounting_opening_balance_lines` | inherited batch | composite `(batch_id,line_no)` membership | complete per batch |
| `accounting_settlement_evidence` | `settled_at` | `created_at` + membership | clearing FIFO memakai journal/lot ordering, bukan net total |
| `approvals` | `requested_at` plus decision/consume/revoke transition times | membership | pending/unconsumed/valid state at `H` tanpa batas umur |
| `cash_sessions` | interval `opened_at`..`closed_at` atau unbounded open | membership + state fields | bukan point classifier; atomic session group menentukan partition |
| `inventory_adjustment_reversals` | `created_at` | membership | reversal chain mengikuti adjustment/movement/journal |
| `inventory_adjustments` | `created_at` | membership | immutable evidence; journal_state drift fail-closed |
| `movements` | `created_at` instant | integer/physical membership; append-only bila registry membuktikan | backdated `<E0` tetap baseline-effect walau ingestion baru |
| `payment_allocations` | `created_at` | membership | closure sale/refund/cash; tidak independen dari parent economic group |
| `posting_requests` | `created_at` | membership + logical key registry | evidence idempotency; payload refs hanya resolver versioned |
| `receivable_document_cancellations` | `created_at` | membership | cancellation lineage complete untuk receivable selected |
| `receivable_documents` | `document_date` date-only/business date | `created_at` + membership | open/partial state at `H` tanpa batas umur |
| `receivable_payment_allocations` | inherits payment effect time; `created_at` diagnostic | `created_at` bila ada + membership | complete per payment dan per selected invoice lineage |
| `receivable_payment_documents` | `received_at` | `recorded_at`/`created_at` + membership | backdated `<E0` adalah baseline-effect walau dibuat setelah cutoff |
| `receivable_payment_tenders` | inherited payment effect time | membership | complete tender set per payment |
| `refund_allocations` | `created_at` | membership | return/original payment/cash/journal closure |
| `refund_repayment_claims` | `created_at` plus verify/cancel lifecycle | membership | unverified state at `H` tanpa batas umur |
| `sale_documents` | `created_at` instant | membership `ref_id` | exact-at-`E0` inclusive hot |
| `sales_return_documents` | `created_at` instant | membership | closure original sale/payment/movement/journal |
| `sales_return_lines` | inherited return `created_at` | membership | complete lines per return |
| `sales_return_reversals` | `created_at` | membership | reversal + original return/sale closure |
| `stock_opname_count_observations` | `counted_at`; `created_at` diagnostic | membership + line/session | observation highwater evidence mengikuti opname group |
| `stock_opname_interim_movements` | `detected_at` | composite `(line_id,movement_id,detection_phase)` membership | complete per selected opname line/session |
| `stock_opname_lines` | lifecycle `created_at/updated_at` | membership + state/version | line group complete per session; posted immutable |
| `stock_opname_sessions` | interval/lifecycle `created_at/posted_at/cancelled_at` plus `initial_movement_highwater_id` | membership + highwater fields | active straddler mengikuti owner gate; tidak boleh baseline `E0` untuk `H0` |
| `fraud_sale_line_evidence` | `created_at` | membership + movement/sale coherence | evidence tidak copy tanpa parent movement/sale |
| `fraud_sale_payment_evidence` | `created_at` | membership + allocation/sale coherence | evidence tidak copy tanpa parent allocation/sale |
| `attachment_blobs` | `first_seen_at/quarantined_at` sebagai lifecycle evidence, bukan economic effect | membership + storage manifest | bytes/file closure, not economic reposting |
| `attachment_events` | `occurred_at` | membership | attachment lineage evidence |
| `attachment_links` | `linked_at` | composite membership + resolver target | target selected menarik link; archive object access harus explicit |
| `attachments` | `uploaded_at` plus review/tombstone lifecycle | membership + blob manifest | active review/quarantine at `H` tanpa batas umur |
| `audit_events` | `occurred_at` | integer highwater + membership digest | polymorphic object/correlation lineage |
| `customer_credit_evaluations` | `transaction_date` bila ada, otherwise `created_at` | membership | evaluation evidence; no economic reposting |
| `customer_manual_hold_events` | `occurred_at` | membership | state-effective chain untuk current hold reconstruction |
| `fraud_finding_reviews` | `reviewed_at` | membership | recursive `previous_review_id` full chain |
| `fraud_finding_reviews_quarantine` | `reviewed_at/quarantined_at` | membership/logical resolver | unresolved quarantine critical |
| `fraud_finding_sources` | `created_at` | composite membership + resolver | source/finding closure |
| `fraud_findings` | `detected_at` | membership | unreviewed state at `H` tanpa batas umur |
| `fraud_policy_active` | `activated_at` | singleton membership | active row always live reference |
| `fraud_policy_versions` | `effective_at/created_at` | membership | active/referenced version lineage |
| `fraud_scan_runs` | `started_at/completed_at` | highwater fields + membership | final scan-to-`H` evidence atau quarantine mode |
| `receivable_followups` | `created_at` | membership + invoice resolver | invoice/customer/open receivable closure |
| `receivable_reminder_deliveries` | `business_date` bila ada, otherwise `created_at`; `sent_at/updated_at` lifecycle | membership + status fields | pending/retry state at `H` |
| `receivable_reminder_outbox_items` | `business_date` bila ada, otherwise `created_at`; `updated_at` lifecycle | membership + status fields | pending/unsent state at `H` |
| `receivable_reminder_runs` | `business_date`; `started_at/finished_at` lifecycle | membership + status fields | running state at `H` |
| `receivable_reminder_snoozes` | `created_at/revoked_at`; `snoozed_until` policy field | membership + status fields | active unrevoked state at `H` |

Table non-selective memakai `temporalRuleRef="none"` kecuali lifecycle mutability memerlukan reconcile time columns; mereka tidak menghasilkan economic activity partition.

## 7. Selector DSL v1 dan predicate semantics

### 7.1 Evaluation model

Selector DSL adalah closed-set AST. Free-form SQL/JavaScript dilarang. Evaluator adalah deterministic total function atas:

```text
PredicateContext {
  row: canonical typed row values,
  tableEntry,
  schemaDescriptor,
  boundaryP0,
  boundaryH,
  E0Utc,
  B0,
  businessTimezone,
  selectionSnapshot: selected object set pada fixpoint iteration,
  resolverIndex,
  closureGroupIndex,
  effectAlgebraIndex,
  environmentMode
}
```

Evaluator tidak boleh membaca wall clock, host locale/timezone, randomness, network, filesystem, mutable database state, atau cache yang tidak hash-bound. Semua comparison memakai typed values canonical.

### 7.2 Node taxonomy

Operand nodes:

```text
{"node":"LITERAL","value":PcTypedValue}
{"node":"COLUMN_REF","column":string}
{"node":"STATE_AT","column":string,"boundary":"P0"|"H"}
```

Predicate nodes:

```text
{"node":"AND","args":PcPredicate[]}
{"node":"OR","args":PcPredicate[]}
{"node":"NOT","arg":PcPredicate}
{"node":"COMPARE_TIME","left":TimeOperand,"op":"<"|"<="|"=="|">="|">","right":TimeOperand}
{"node":"IN_STATE","state":StateOperand,"values":PcTypedValue[]}
{"node":"RESOLVES_TO","resolver":string,"typeColumn":string|null,"idColumn":string|null,"expect":"SELECTED"|"ARCHIVE_ONLY"|"EXISTS"|"NOT_MISSING"|"NON_ENTITY"}
{"node":"FK_EXISTS","edge":string}
{"node":"GROUP_MEMBER","group":string,"role":"root"|"member"|"any"}
{"node":"MEMBERSHIP_PRESENT","boundary":"P0"|"H","table":string,"key":"$rowIdentity"}
```

`TimeOperand` adalah `COLUMN_REF` temporal, `LITERAL` temporal canonical, atau `STATE_AT` temporal. `StateOperand` adalah `COLUMN_REF` atau `STATE_AT`. Operand temporal harus menghasilkan canonical instant microseconds atau date ordinal sesuai temporal rule. Mencampur instant dan date ordinal dalam satu `COMPARE_TIME` adalah type error validation.

### 7.3 Boolean/error semantics

Predicate menghasilkan tepat satu:

```text
TRUE | FALSE | EVALUATION_ERROR(reason)
```

Error bersifat strict/propagating: `AND`, `OR`, dan `NOT` tidak menelan error. Ini sengaja bukan SQL three-valued logic. Error valid meliputi malformed critical time, missing required column value, resolver error, unknown state, type mismatch, boundary mismatch, atau reference ambiguous. `NULL` yang legal harus dinyatakan melalui null rule/predicate eksplisit; null bukan error otomatis.

`COMPARE_TIME`:

- exact-at-`E0` harus memakai operand kanan `E0` dan op `>=` untuk hot seed;
- `<E0` berarti strictly less; tidak ada inclusive ambiguity;
- date-only operands dibandingkan terhadap `B0` ordinal;
- malformed time menghasilkan error, bukan false;
- missing optional time hanya false bila temporal rule menyatakan optional/noncritical; critical missing error.

`STATE_AT(column,boundary)` membaca state row pada snapshot typed boundary. `STATE_AT(...,"P0")` hanya legal untuk input baseline; selain itu validation error. Runtime tidak boleh mensimulasikan state masa lalu dari mutable field tanpa evidence.

`IN_STATE` membandingkan typed exact values. Tidak ada case folding/coercion. Empty `values` valid sebagai always-false, tetapi harus disengaja; validator memberi warning nonfatal hanya pada fixture mode, production fail bila membuat seed impossible tanpa rationale.

`RESOLVES_TO` memakai resolver inventory. `EXISTS` berarti target entity ada pada universe `H` tanpa mempedulikan selected/archive; `SELECTED` hanya true setelah target masuk selection set; `ARCHIVE_ONLY` true bila target ada tetapi tidak selected dan berada dalam archive complement; `NOT_MISSING` true untuk `SELECTED` atau `ARCHIVE_ONLY`; `NON_ENTITY` true hanya untuk resolver targetKind non-entity. Missing/ambiguous tidak pernah true.

`FK_EXISTS(edge)` mengevaluasi target foreign key. Nullable FK `NULL` mengikuti edge nullable policy. Non-null mandatory FK missing/ambiguous error/quarantine. Edge harus terdaftar pada table entry; free inference dilarang.

`GROUP_MEMBER` hanya bergantung pada declarative group membership, bukan recursive runtime guess. Ia digunakan untuk seed/reverse closure yang memang menyatakan group membership.

`MEMBERSHIP_PRESENT` mengecek canonical key pada typed boundary role. Ia tidak memakai timestamp ordering.

### 7.4 Predicate validation

Build-time validation wajib fail-closed bila:

1. node/operator/value unknown;
2. operand type mismatch;
3. column tidak ada atau storage type incompatible;
4. boundary role illegal;
5. resolver/edge/group tidak terdaftar;
6. recursive predicate tidak punya termination proof;
7. predicate memakai SQL/free-form string;
8. selective entry tidak punya positive/negative fixture id;
9. two predicates byte-different tetapi semantically duplicate tanpa canonical normalization;
10. predicateDigest tidak stabil lintas canonical serialization.

Predicate digest:

```text
predicateCanonicalBytes = canonicalJson(predicateObject)
predicateDigest = sha256(text32("archive-cutoff-selector-predicate/v1") || lp32(predicateCanonicalBytes))
```

## 8. Selection/closure execution semantics

### 8.1 Normative algorithm

Algorithm bukan implementation code, tetapi behavior wajib equivalent:

```text
validateRegistrySchemaBinding()
validateBoundaryBinding()
compileTemporalCutoff()
validateResolversAndEffectRules()

selected = empty canonical object set
seeds = empty evidence set
for each row in typed universe H in canonical streaming order:
    context = canonicalRowContext(row)
    seedResults = evaluate all copySeedRules + openStatePredicate applicable
    if any EVALUATION_ERROR critical: mark row REJECT_QUARANTINED
    if any seed TRUE: add row object identity to selected with seed evidence

repeat until fixpoint:
    before = selected digest/count
    expand mandatory non-null FK parents
    expand nullable non-null FK parents according to policy
    expand reverse closure edges
    expand polymorphic resolver targets/sources
    complete atomic closure groups
    expand recursive reversal/correction/self edges
    if expansion missing/ambiguous critical: mark originating group quarantined
    if selected digest/count == before: stop

classify every row/object in universe exactly once
validate closure group completeness
validate partition invariants and conservation inputs
emit canonical evidence streams/digests
```

Ordering eksekusi boleh streaming/batched, tetapi final selection set, partition, counts, dan digests harus deterministic dan independent dari scan order. Online pre-copy hanya cache/staging; final closeout recompute dari nol terhadap `S_final`.

### 8.2 Atomic closure groups

`PcClosureGroup`:

```text
PcClosureGroup = {
  "closureGroupId": string,
  "rootTables": string[],
  "memberRules": PcPredicate[],
  "requiredCompletion": "all-members-or-quarantine",
  "partitionImpact": "group-completion-only"|"economic-effect-preserving",
  "groupDigestRule": "canonical-member-key-chain-v1",
  "notes": string
}
```

Groups minimum dan isi atomic wajib:

| Group | Isi minimum atomic |
|---|---|
| `sale` | sale document + semua movement sale lines + semua payment allocations + sale journal + journal lines + fraud sale line/payment evidence + attachments/links/events yang resolve ke sale/payment + approvals/audit lineage yang direferensikan |
| `return` | return document + semua return lines + refund allocations + repayment claims + reversal documents + original sale/payment/movement/journal lineage + inventory movements + approvals/audit/attachments |
| `receivable_payment` | payment document + semua tenders + semua allocations + reversal chain + journal/lines + invoices touched + cancellation lineage + cash session linkage + approvals/audit/attachments |
| `cash_session` | cash session + seluruh sale/payment/refund/return-reversal operational rows yang menyebut session + journal cash lines + drawer variance decisions + approvals/audit lineage |
| `opname` | session + semua lines + observations + interim movements + inventory adjustments/reversals + journals/approvals/audit + movement evidence yang diperlukan highwater |
| `journal` | journal entry + semua lines + recursive reversal/correction chain + source document closure + opening/settlement/domain evidence yang menunjuk journal itu |
| `fraud_finding` | finding + semua sources + scan run + policy version/active linkage + full review chain recursive + audit events + quarantine review rows terkait |
| `attachment` | blob + attachment + links + events untuk object target selected |

Partial group adalah failure/quarantine, bukan warning. Bila group terlalu besar, resolver adalah owner decision/quarantine sesuai gate; tidak boleh partial copy silent.

### 8.3 Closure group digest

```text
closureMemberLeaf =
  sha256(text32("archive-cutoff-closure-member/v1")
         || text32(closureGroupId)
         || text32(table)
         || lp32(canonicalRowKeyBytes)
         || raw32(rowDigest))
closureGroupDigest =
  orderedDigestChain("archive-cutoff-closure-group/v1", memberLeavesCanonicalOrder)
```

`closurePathDigest` pada partition manifest mengikat group digest + edge path canonical. Group id pada manifest harus resolve ke digest ini; prose label saja tidak cukup.

## 9. Partition oracle exact

### 9.1 Enum dan precedence

Authoritative upstream enum `CF-PARTITION-ENUM-V1`:

```text
EXACT_ACTIVITY_COPY
BASELINE_EFFECT
REFERENCE_COPY
ARCHIVE_ONLY_DETAIL
REJECT_QUARANTINED
```

Precedence:

```text
REJECT_QUARANTINED
  > EXACT_ACTIVITY_COPY
  > BASELINE_EFFECT
  > REFERENCE_COPY
  > ARCHIVE_ONLY_DETAIL
```

Precedence tidak boleh menurunkan economic effect menjadi reference. Bila satu row memenuhi exact dan baseline sekaligus karena model waktu ambiguous, row masuk `REJECT_QUARANTINED`, bukan ditebak. Reason codes additive disimpan terpisah dari partition tunggal.

`COPY_FORWARD_ACTIVITY`, `ARCHIVE_ONLY`, `QUARANTINED`, dan `EXACT_NEW` bukan upstream migration output. Mereka hanya compatibility/read-model/origin labels downstream melalui `CF-BRIDGE-VISIBILITY-MAP-V1`; tidak boleh disimpan sebagai authoritative partition.

### 9.2 Output row contract

Untuk setiap selective source row, partition oracle output logical minimum:

```text
tableName
primaryKey:PcKey
sourceRowDigest
partition
partitionEnumVersion="CF-PARTITION-ENUM-V1"
reasonCodes[]
baselineMembership:"INCLUDED_IN_BASELINE"|"PRESENT_AT_P0_NO_BASELINE_EFFECT"|"ABSENT_AT_P0"|"NOT_EVALUATED"
baselineMembershipRef|null
economicEffectRuleId|null
closureGroupId|null
closurePathDigest|null
selectionSeedDigests[]
evaluationError|null
```

Output row harus deterministic canonical. Copied rows wajib row-level manifest. `ARCHIVE_ONLY_DETAIL` boleh complement ringkas hanya bila sufficiency rules section 15 pass.

### 9.3 Truth table classification

| economically material? | effect vs `E0` | oracle membership | result authoritative |
|---|---|---|---|
| no | any | any | `REFERENCE_COPY`/`ARCHIVE_ONLY_DETAIL` sesuai closure |
| yes | `>=E0` | any | `EXACT_ACTIVITY_COPY`; effect applied once post-baseline |
| yes | `<E0` | `INCLUDED_IN_BASELINE` | `BASELINE_EFFECT` + represented |
| yes | `<E0` | absent/not present at `P0` | `BASELINE_EFFECT` + `LATE_BACKDATED_NOT_IN_T0_BASELINE`; apply once as post-baseline adjustment |
| yes | `<E0` | `PRESENT_AT_P0_NO_BASELINE_EFFECT` | contradiction; quarantine/STOP |
| unknown/malformed | any | any | quarantine/STOP |

Compatibility literals `ALREADY_REPRESENTED_IN_T0_BASELINE` dan `LATE_BACKDATED_NOT_IN_T0_BASELINE` tetap wire/data compatibility v1. Interpretasi authoritative mereka adalah `E0/P0`. Canonical names berbasis `P0` hanya boleh additive dengan mapping exact.

### 9.4 Conflict resolution exact

1. Critical malformed/impossible/contradictory evidence selalu `REJECT_QUARANTINED`.
2. Exact-at-`E0` adalah exact candidate; tidak masuk baseline.
3. Row valid `>=E0` tidak menjadi baseline walau parent/lineage pre-cutoff.
4. Row `<E0` yang economically material tidak boleh direduksi menjadi `REFERENCE_COPY` hanya karena diperlukan lineage.
5. Bila oracle membership tidak dapat dibuktikan, engine tidak boleh menebak represented/unrepresented; quarantine/STOP.
6. Group completion dapat menarik row tambahan, tetapi tidak mengubah economic classification row itu.
7. Jika exact dan baseline sama-sama applicable karena temporal rule ambiguous, itu conflict critical => quarantine dan registry invalid sampai amendment.
8. Tie-breaker integer hanya ordering deterministic untuk reason/evidence pada partition sama; tidak override precedence.
9. Owner decision absent bukan alasan memilih strategy; production-shaped seal STOP.

### 9.5 Exactly-once invariants

Untuk setiap selective table `T`:

```text
count(EXACT_ACTIVITY_COPY)
+ count(BASELINE_EFFECT)
+ count(REFERENCE_COPY)
+ count(ARCHIVE_ONLY_DETAIL)
+ count(REJECT_QUARANTINED)
= count(source_rows_at_H_T)
```

Ditambah:

- disjointness: tidak ada canonical key sama pada dua partitions;
- no double representation antara exact activity, baseline effect, reference, archive-only;
- conservation inputs reconcile terhadap archive source aggregate;
- deterministic ordering/hash;
- snapshot/typed-boundary pinning;
- zero unresolved critical quarantine untuk production-shaped seal/GO.

Oracle inventory wajib tetap: purchase `+10`, sale ingestion-baru backdated `-4`, sale valid post-cutoff `-2` menghasilkan final qty `4`; double-count `0` dan gap `8` harus gagal.

## 10. Baseline membership oracle rows

### 10.1 Artifact pair

Baseline binding valid hanya dengan pair content-addressed:

```text
copyforward-baseline-membership-oracle-manifest.v1
copyforward-baseline-membership-oracle-rows.v1.jsonl
```

Manifest adalah canonical JSON berisi schema/version, source snapshot identity, `P0` typed boundary vector, per-table boundary kind/key columns/count/key digest/row digest, ordering proof, chunk count/bytes/digests, totals, inclusion count per grain, algorithm versions, signature envelope. Rows JSONL canonical sorted lexicographically by `(tableName, primaryKey.tupleHex)`. Setiap row pada typed universe `P0` muncul tepat satu kali. Digest-only aggregate tidak cukup.

### 10.2 Oracle row schema exact

Setiap line adalah canonical JSON object:

```text
{
  "artifactSchema":"kasir-sendiri.copyforward-baseline-membership-row.v1",
  "tableName":string,
  "primaryKey":PcKey,
  "boundaryPosition":PcTypedValue|null,
  "baselineMembership":"INCLUDED_IN_BASELINE"|"PRESENT_AT_P0_NO_BASELINE_EFFECT",
  "baselineGrainRefs":string[],
  "baselineRowDigests":hex-sha256[],
  "economicEffectRuleId":string,
  "sourceRowDigest":hex-sha256
}
```

`PRESENT_AT_P0_NO_BASELINE_EFFECT` berarti row physically present pada input baseline tetapi tidak mempunyai economic effect pada grain baseline; ia bukan late-backdated. Absence berarti row tidak ada pada input baseline, bukan “sengaja excluded”. Unknown membership/disposition fail-closed.

### 10.3 Reconciliation rules

Verifier wajib:

1. recompute rows stream digest/count dari bytes exact;
2. compare count/digest per table terhadap `P0_T`;
3. verify sorted order `(tableName, tupleHex)`;
4. verify one row per key exactly once;
5. verify source row digest independent;
6. verify baseline grain refs resolve ke baseline artifact rows/equations;
7. verify manifest total equals rows stream total;
8. reject rows outside typed universe `P0` dan missing rows inside `P0`.

Production-shaped copy-forward seal tanpa pair oracle, pair unsigned/unverified, count/digest mismatch, atau version mismatch fail-closed.

## 11. Fixture algebra

### 11.1 Tujuan

Fixture algebra memastikan positive/negative oracle dapat dibangun deterministic tanpa implementation production. Fixture adalah data contract, bukan production artifact. Environment tag wajib explicit `fixture`; tidak boleh disajikan sebagai production/rehearsal evidence.

### 11.2 Fixture object logical

```text
PcFixture = {
  "fixtureId": string,
  "fixtureVersion": 1,
  "environment":"fixture",
  "description": string,
  "baseFixtureRef": string|null,
  "operations": PcFixtureOperation[],
  "expected": PcFixtureExpectation[],
  "negativeOfFixtureRef": string|null,
  "fixtureDigest": hex-sha256|null
}
```

Operations sorted by explicit ordinal, bukan array incidental order:

```text
PcFixtureOperation = {
  "ordinal": integer,
  "op":
    "insert-row"|"update-mutable-row"|"delete-derived-row"|"link-edge"|
    "set-state"|"set-time"|"compile-cutoff"|"declare-boundary"|
    "declare-oracle-membership"|"close-group"|"tamper-byte"|
    "remove-field"|"rename-field"|"change-type"|"introduce-unknown-table"|
    "introduce-unknown-column"|"introduce-unknown-enum"|"expect-error",
  "table": string|null,
  "key": PcKey|null,
  "rowValues": object|null,
  "edgeId": string|null,
  "payload": object|null,
  "expectedError": string|null
}
```

Expectations:

```text
PcFixtureExpectation = {
  "expectationId": string,
  "kind":
    "partition"|"count"|"digest"|"oracle-row"|"closure-complete"|
    "hash-equality"|"complement-sufficient"|"validation-pass"|"validation-fail",
  "table": string|null,
  "key": PcKey|null,
  "partition": partitionClass|null,
  "count": decimal-nonnegative-integer-string|null,
  "digest": hex-sha256|null,
  "reason": string|null
}
```

### 11.3 Algebra rules

1. `F0` adalah empty fixture berisi schema descriptor synthetic minimal, registry reference, cutoff compiler output explicit, dan typed boundary kosong.
2. `insert-row` hanya valid bila key tidak ada; duplicate insert fail fixture build.
3. `update-mutable-row` hanya valid untuk columns yang dinyatakan mutable; immutable update adalah negative fixture expectation, bukan silent mutation.
4. `delete-derived-row` hanya untuk derived fixture rows; selective/source facts immutable tidak dapat dihapus dalam positive algebra.
5. `link-edge` menambah evidence edge, bukan mengarang FK schema.
6. `declare-boundary` wajib reconcile count/digest universe fixture.
7. `declare-oracle-membership` harus menghasilkan oracle row valid atau negative mismatch explicit.
8. Composition `F1 ∘ F2` adalah apply operations `F1` lalu `F2` berdasarkan ordinal stable; conflict terakhir hanya valid bila operation memang mutation legal.
9. Negative transform harus menamai exact mutation (`tamper-byte`, `remove-field`, `rename-field`, `change-type`, unknown injection, digest mismatch) dan expected failure reason.
10. Fixture digest dihitung atas canonical fixture object tanpa field `fixtureDigest` lalu disimpan sebagai field itu; verifier recompute.
11. Fixture positive dan negative per selective table wajib ada. Negative minimal membuktikan archive-only row tidak ikut hanya karena tanggal/kebetulan dan lineage row tidak hilang hanya karena business date pre-cutoff.

## 12. Hash equality dengan selection matrix dan manifest lintas lane

### 12.1 Binding exact

`copyforward-selection-matrix.v1` adalah derived executable binding. Artifact digest matrix tidak sama dengan artifact digest registry karena schema/role berbeda. Yang wajib equal adalah binding semantic berikut:

```text
selectionMatrix.registryBinding.artifactSchema
  == "archive-cutoff-partition-closure-registry.v1"
selectionMatrix.registryBinding.registryContentId
  == registryContentId
selectionMatrix.registryBinding.registryVersion
  == registry.registryVersion
selectionMatrix.registryBinding.partitionEnumVersion
  == registry.partitionEnumVersion
selectionMatrix.registryBinding.selectionAlgorithmVersion
  == registry.selectionAlgorithmVersion
selectionMatrix.registryBinding.canonicalizationSuiteVersion
  == registry.canonicalizationSuiteVersion
selectionMatrix.registryBinding.predicateDslVersion
  == registry.predicateDslVersion
```

### 12.2 Per-table semantic projection equality

Digest entry registry:

```text
registryTableEntryDigest(T) =
  sha256(text32("archive-cutoff-registry-table-entry/v1")
         || lp32(canonicalJson(registry.tableEntries[T])))
```

Matrix wajib memuat `tableBindings[]` dengan `(table, registryTableEntryDigest)` untuk seluruh registry entries yang relevant. Verifier membandingkan exact vector terhadap registry. Untuk selective entries, semantic projection fields berikut harus equal byte/value canonical exact, bukan “semantic equivalence” yang dinilai implementer:

```text
copyClass
rowIdentity
ingestionBoundaryKind
temporalRuleRef
mutationClass
openStatePredicate
atomicClosureGroup
closureEdges
polymorphicResolverRefs
economicEffectRule
copySeedRules
archiveOnlyRationale
conservationAccount
quarantineBehavior
```

Predicates/edges/rules pada matrix harus disimpan sebagai canonical AST/object bytes yang sama dengan registry, atau matrix harus menyimpan digest canonical object itu tanpa rewriting. Kompilasi execution-only (indexing, topological ordering, batching, lowering) tidak boleh menjadi sumber semantic comparison dan tidak boleh menggantikan canonical source bytes/digest. Tidak ada normalisasi semantic tambahan di luar canonical JSON/AST v1; bila implementasi membutuhkan rewriting semantic, artifact matrix invalid sampai schema amendment.

Matrix boleh menambah execution-only fields (batching, mutable reconcile refs, topological hints, fixture execution metadata). Fields itu tidak boleh mengubah semantics. Bila semantic projection byte/value berbeda atau canonical source bytes/digest absent, hash equality test fail-closed.

### 12.3 Cross-artifact equality matrix

| Artifact pair | Equality required |
|---|---|
| boundary manifest ↔ registry | same registry content id/version/canonicalization/partition enum |
| `_cf_session` exported evidence ↔ registry | same registry content id/version/canonicalization/partition enum/selection algorithm |
| selection matrix ↔ registry | registry binding equality + table entry digest vector equality |
| row partition manifest ↔ selection matrix | same selection matrix digest + partition enum + selection algorithm |
| projection/federated manifest ↔ row partition manifest | same partition enum and manifest digest refs; translation memakai `CF-BRIDGE-VISIBILITY-MAP-V1` |
| closure attestation ↔ prior artifacts | refs/digests consistent; no substitution across environment |

Mismatch apa pun fail-closed. Synthetic fixture hanya boleh memakai environment tag `fixture`; rehearsal/production substitution fail.

## 13. Fail-closed validation dan unknown behavior

### 13.1 Validation pipeline order

Independent validator wajib menjalankan order ini; recompute semantics sebelum signature/trust acceptance:

```text
1. parse canonical JSON; reject duplicate key/trailing newline/unknown encoding
2. validate artifact schema/version/critical fields/types/cardinality
3. validate internal enum/reference/ordering/duplicate rules
4. validate registry terhadap schema descriptor
5. validate temporal compiler output/timezone metadata
6. validate typed boundary universe P0/H
7. validate resolver inventory/effect algebra refs
8. validate predicates dan closure graph termination
9. execute/recompute partition oracle fixture atau snapshot evidence
10. validate membership oracle pair dan conservation equations
11. validate selection matrix binding/hash equality
12. validate archive-only complement sufficiency
13. validate environment/artifact roles/custody/signature envelope
```

Signature tidak menggantikan semantic recomputation.

### 13.2 Machine-readable validation reason taxonomy minimum

Implementation harus memakai stable reason strings. Daftar minimum; tambahan hanya additive namespaced dan tidak menggantikan critical failure:

```text
REGISTRY_SCHEMA_MISMATCH
REGISTRY_VERSION_UNKNOWN
REGISTRY_CRITICAL_FIELD_MISSING
REGISTRY_CRITICAL_FIELD_UNKNOWN
REGISTRY_DUPLICATE_ID
REGISTRY_TABLE_UNKNOWN
REGISTRY_TABLE_MISSING
REGISTRY_COLUMN_UNKNOWN
REGISTRY_COLUMN_TYPE_MISMATCH
REGISTRY_COLLATION_MISMATCH
REGISTRY_BOUNDARY_KIND_MISMATCH
REGISTRY_TEMPORAL_RULE_UNKNOWN
REGISTRY_EFFECT_RULE_UNKNOWN
REGISTRY_RESOLVER_UNKNOWN
REGISTRY_CLOSURE_GROUP_UNKNOWN
REGISTRY_PREDICATE_UNKNOWN_NODE
REGISTRY_PREDICATE_TYPE_MISMATCH
REGISTRY_PREDICATE_NONTERMINATING
REGISTRY_ENUM_UNKNOWN
REGISTRY_EXTENSION_CRITICAL_UNKNOWN
CANONICAL_JSON_DUPLICATE_KEY
CANONICAL_JSON_TRAILING_NEWLINE
CANONICAL_VALUE_TYPE_UNSUPPORTED
CANONICAL_REAL_NONFINITE
CANONICAL_REAL_NEGATIVE_ZERO_UNSUPPORTED
CANONICAL_TEXT_BYTE_ACCESS_UNAVAILABLE
BOUNDARY_UNIVERSE_INCOMPLETE
BOUNDARY_DIGEST_MISMATCH
BOUNDARY_ROLE_CONFUSION
UNDECLARED_ARCHIVE_ROW
UNRESOLVED_MALFORMED_TIME
TEMPORAL_TYPE_MISMATCH
POSTDATED_POLICY_UNRESOLVED
RESOLVER_REFERENCE_UNKNOWN
RESOLVER_TARGET_MISSING
RESOLVER_TARGET_AMBIGUOUS
CLOSURE_GROUP_PARTIAL
PARTITION_AMBIGUOUS_EXACT_BASELINE
PARTITION_COMPLETENESS_MISMATCH
PARTITION_DOUBLE_REPRESENTATION
ORACLE_ROW_MISSING
ORACLE_ROW_EXTRA
ORACLE_ROW_DIGEST_MISMATCH
ORACLE_MEMBERSHIP_UNKNOWN
SELECTION_MATRIX_REGISTRY_HASH_MISMATCH
SELECTION_MATRIX_ENTRY_HASH_MISMATCH
ARCHIVE_COMPLEMENT_INSUFFICIENT
CONSERVATION_INVARIANT_MISMATCH
ENVIRONMENT_SUBSTITUTION
SYNTHETIC_AS_PRODUCTION
```

Fail-closed berarti tidak ada heuristic fallback. Noncritical quarantine hanya boleh bila registry `quarantineBehavior` eksplisit dan owner resolution artifact ada; production seal tetap nol unresolved critical quarantine.

### 13.3 Unknown table/field/type/value matrix

| Case | Behavior exact |
|---|---|
| schema descriptor punya user table tanpa registry entry | build/validation fail `REGISTRY_TABLE_UNKNOWN` |
| registry entry menunjuk table tidak ada | fail `REGISTRY_TABLE_MISSING` |
| predicate/edge/temporal/conservation field menunjuk column tidak ada | fail `REGISTRY_COLUMN_UNKNOWN` |
| storage/declared type/collation incompatible | fail type/collation mismatch |
| unknown SQLite storage type/unsupported generated value | row/artifact invalid; no coercion |
| unknown predicate node/operator/enum/resolver/effect rule | registry invalid fail-closed |
| unknown reference type pada polymorphic surface | fail `RESOLVER_REFERENCE_UNKNOWN` |
| known reference type tanpa resolver | fail `RESOLVER_REFERENCE_UNKNOWN` |
| missing mandatory target | critical quarantine/`RESOLVER_TARGET_MISSING` |
| ambiguous target | critical quarantine/`RESOLVER_TARGET_AMBIGUOUS` |
| unknown partition/visibility enum di consumer | consumer fail-closed |
| unknown critical extension | production verifier reject |
| malformed time critical | `UNRESOLVED_MALFORMED_TIME` quarantine/STOP |
| valid postdated value | entity policy exact: accepted dengan reason atau quarantine; never silent-correct |
| fixture tagged production | `SYNTHETIC_AS_PRODUCTION` |

## 14. Conservation invariants

### 14.1 Universal invariants

Verifier wajib membuktikan:

1. partition completeness/disjointness section 9.5;
2. copied row canonical keys unique lintas table/partition identity;
3. copied rows + sufficient archive complement reconstruct exact set difference `U_T(H) \ copiedKeys_T`;
4. baseline membership oracle count/digest reconcile `P0`;
5. boundary key/row digests reconcile `H`;
6. selection matrix binding hash equality pass;
7. no physically copied `BASELINE_EFFECT`/`REFERENCE_COPY` dihitung ulang sebagai hot exact activity;
8. semua effects economically material applied exactly once.

### 14.2 Inventory

Grain minimum: company per `itemId` dan location decomposition per `(itemId,locationId)`. Exact units: scaled qty dan cost numerator minor × scaled qty; rounded moving-average unit cost bukan authority.

Equations minimum:

```text
sumLocations(qtyScaled) == company.qtyScaled
sumLocations(costedQtyScaled) == company.costedQtyScaled
sumLocations(costSumMinorUnits) == company.costSumMinorUnits
company baseline + exactly-once hot/late costed movement effects == full-history oracle cost state
```

Movement effect algebra minimum HEAD: sale qty negatif pada `from_loc` dengan cost evidence; purchase qty positif pada `to_loc`; transfer satu fact negatif/positif pada dua lokasi dengan cost basis sama dan no double-count; adjust signed qty satu lokasi dengan valued/unvalued explicit; bundle_out qty negatif pada `from_loc` dengan cost exception explicit; reversal/adjustment/opname inverse/signed effect hanya melalui explicit linkage, bukan inferensi sign. Unknown movement/effect rule STOP.

### 14.3 Accounting GL

Dimensional grain tidak boleh direduksi. Null dimensions typed, bukan omission. Equations minimum:

```text
sum journal line debit/credit per dimension vector <B0 == baseline dimensional debit/credit
balanced-journal invariant atau exception critical explicit untuk setiap journal
baseline + exactly-once copied journal effects == full-history journal oracle untuk report grain yang diverifikasi
```

Baseline harus cukup untuk trial balance, cash reconciliation, inventory account reconciliation, counterparty receivable, clearing, dan audit dimension detail.

### 14.4 Clearing

Per unresolved FIFO lot:

```text
remainingDebitMinor = originalDebitMinor - consumedDebitMinor
remainingDebitMinor >= 0
sum unresolved lots + credit excess per dimension == replay account 1020 state at B0/E0
```

Rules: debit membentuk lot, credit consume FIFO, credit excess disimpan terpisah, ordering `document_date,posted_at,journal_no,line_no`. Settlement evidence tidak menunjuk sale/payment origin; direct sale lineage tidak boleh diklaim. Net saldo saja invalid.

### 14.5 Receivable

Equation mengikuti exact-money derivation HEAD:

```text
allocated = paymentAllocationsTotal - reversalAllocationsTotal
reversalAllocationsTotal <= paymentAllocationsTotal
beforeCancellation = initialOutstandingMinor - allocated
beforeCancellation >= 0
outstandingMinor = beforeCancellation - cancellationMinor
outstandingMinor >= 0
```

Cancellation constraints mengikuti runtime exact derivation: cancellation hanya full cancellation equal outstanding before cancellation dan tidak valid setelah net positive payment kecuali reversal mengembalikan invoice sesuai kontrak. Open/partial positions menarik full allocation/cancellation lineage tanpa batas umur. `original_amount_unknown` adalah live-state exception explicit, bukan zero silent.

### 14.6 Cash session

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

Selector hanya `opened_at>=E0 OR closed_at>=E0` tidak pernah cukup. Cash session group harus atomic atau owner-approved mode baseline/decomposition valid. Mode full atomic copy menjadikan baseline proof/conservation artifact, bukan sumber double-count.

### 14.7 Opname

Active straddler tidak boleh memakai inventory baseline `E0` sebagai book qty `H0`. Artifact yang dipilih owner harus membuktikan:

```text
bookQtyScaledAtH0
companyCostedQtyScaledAtH0
companyCostSumMinorUnitsAtH0
movement delta digest H0..E0
interim movement digest
observation/adjustment lineage digest
```

Tanpa owner mode close/cancel/per-session baseline/delta copy/quarantine, migration production STOP.

### 14.8 Fraud/evidence count conservation

Fraud scan coverage harus memilih tepat satu mode sah: complete scan-to-`H` atau unscanned archive tail quarantined/owner-approved federated equivalence. Checkpoint tidak boleh maju ke `H` tanpa evidence. Post-cutover scan hot+federated archive harus equivalent dengan scan full-history untuk rolling window relevan. Count/checkpoint/highwater/dedupe evidence reconcile sebagai machine measurements, bukan boolean self-assertion.

## 15. Archive-only complement sufficiency

### 15.1 Complement schema minimum

`copyforward-archive-only-complement.v1` canonical entries per `(table,partition)` memuat:

```text
tableName
partition="ARCHIVE_ONLY_DETAIL"
sourceRowCount
canonicalKeyDigest
rowDigest|null
firstKey:PcKey|null
lastKey:PcKey|null
integerHighwater:decimal-int64-string|null
typedBoundaryRef
exclusionRationale
complementStreamRefs[]
completenessEquationRef
```

### 15.2 Sufficiency predicate exact

Complement valid hanya bila verifier dapat membuktikan exact set difference:

```text
archiveOnlyKeys_T = universeKeys_T(H) - copiedKeys_T
count(archiveOnlyKeys_T) == complement.sourceRowCount
orderedCanonicalKeyDigest(archiveOnlyKeys_T) == complement.canonicalKeyDigest
```

Sufficiency rules:

1. Count+digest saja cukup hanya bila consumer bound set tidak memerlukan row/key-level detail untuk table itu dan registry menyatakan rationale machine-checkable.
2. Row-level complement stream wajib bila salah satu benar:
   - WS-03e report family dapat drill down/detail/as-of atas table;
   - verifier memerlukan exact set-difference keys;
   - key/idempotency/highwater reuse prevention memerlukan key-level evidence;
   - fraud/audit/export/evidence lineage dapat menunjuk row archive;
   - temporal crossing report memerlukan row-level federation;
   - rationale berupa prose informal saja.
3. Default konservatif untuk selective fact/lineage tables adalah row-level canonical key stream, kecuali artifact measurement membuktikan count/digest sufficient untuk semua consumers yang terdaftar.
4. Bila row-level stream dibutuhkan tetapi absent/incomplete/mismatch, complement `ARCHIVE_COMPLEMENT_INSUFFICIENT` dan crossing fail.
5. Complement tidak pernah menggantikan membership oracle `P0`; keduanya boundaries berbeda.

Complement stream bila ada harus canonical JSONL sorted by `(tableName, primaryKey.tupleHex)`, streaming digest, chunk/count/bytes reconcile, dan content-addressed. Large archive tails diukur dalam rehearsal; ukuran besar bukan alasan silent insufficiency.

## 16. Golden fixture vectors wajib

### 16.1 Canonical byte vectors

Golden vector artifact role `canonicalization-golden-vectors` wajib memuat setidaknya vector berikut. Implementor tidak boleh mengubah expected bytes.

| Vector | Input logical | Expected canonical bytes hex/text |
|---|---|---|
| `GV-CANON-JSON-001` | object logical `{"b":1,"a":"x"}` | bytes text `{"a":"x","b":1}`; sha256 `cdab067e9f3beb32d1252cfd63e492592fecbf591b0d08cadb24bb17f3864246` |
| `GV-TYPED-NULL-001` | SQL NULL | `00` |
| `GV-TYPED-INT-000` | integer `0` | `010000000000000000` |
| `GV-TYPED-INT-NEG1` | integer `-1` | `01ffffffffffffffff` |
| `GV-TYPED-INT-MAX` | integer `9223372036854775807` | `017fffffffffffffff` |
| `GV-TYPED-INT-MIN` | integer `-9223372036854775808` | `018000000000000000` |
| `GV-TYPED-REAL-1P5` | REAL `1.5` bits `3ff8000000000000` | `023ff8000000000000` |
| `GV-TYPED-TEXT-A` | TEXT `A` | `030000000141` |
| `GV-TYPED-TEXT-EACUTE` | TEXT `é` UTF-8 | `0300000002c3a9` |
| `GV-TYPED-BLOB-EMPTY` | empty BLOB | `0400000000` |
| `GV-TYPED-BLOB-00FF` | BLOB bytes `00 ff` | `040000000200ff` |
| `GV-TUPLE-COMPOSITE-001` | tuple `[integer 1, text "A", NULL]` | `0000000301000000000000000103000000014100` |
| `GV-EMPTY-KEYCHAIN-001` | empty ordered boundary key chain domain `archive-cutoff-boundary-keys/v1` | `c91c56ec79fe64adac594ebcbaff489abd3327a3fd634874f282abafdf2f2144` |
| `GV-ROWDIGEST-001` | synthetic table `fixture_rows(id INTEGER, note TEXT)` row `(1,"A")` | `f813043e8f8a13aeb9596bbe916b10965d7b2db17386983f760b3f5f220fbacc` |
| `GV-BASELINE-ROWDIGEST-001` | synthetic baseline table `fixture_baseline(id INTEGER)` row `(1)` | `f914cfadf1872a50b1928ce52a2d6e2701de781d6711f38045c2d0f40e0d045f` |

Negative canonical vectors wajib: duplicate JSON key, trailing newline pada manifest JSON tunggal, non-finite REAL, negative zero tanpa opt-in, integer di luar int64, invalid UTF-8/non-byte-preserving TEXT access, `NULL` vs absent confusion, Unicode normalization, collation/case-folded digest, composite key null component omission, hidden rowid ambiguity, `NOCASE` logical duplicate, SQL collation anti-correlation ordering.

### 16.2 Timezone/cutoff vectors

Minimum:

1. local midnight Asia/Jakarta: bila local midnight pada `B0=2026-12-01` adalah `2026-12-01T00:00:00+07:00`, maka `E0Utc=2026-11-30T17:00:00Z`; angka ini hanya invariant contoh, bukan tanggal production;
2. exact-at-`E0` hot/exact candidate;
3. one microsecond before `E0` baseline/economic pre-cutoff bila economically material;
4. one microsecond after `E0` exact candidate;
5. date-only `B0` exact-side menurut entity rule;
6. host timezone non-Jakarta menghasilkan output sama;
7. explicit non-midnight production reject;
8. malformed `not-a-date`, impossible year `1970`/`9999` di luar grammar/range implementation, mixed timezone grammar, missing timezone pada datetime critical => quarantine/fail sesuai policy.

### 16.3 Partition oracle vectors

| Vector | Setup minimal | Expected |
|---|---|---|
| `GV-PART-EXACT-E0` | economically material row effect exactly `E0` | `EXACT_ACTIVITY_COPY`; tidak masuk baseline |
| `GV-PART-BASELINE-REP` | economically material row `<E0`, present `P0`, `INCLUDED_IN_BASELINE` | `BASELINE_EFFECT` represented; tidak double-count |
| `GV-PART-BASELINE-LATE` | economically material row `<E0`, absent `P0` karena ingestion setelah baseline cut | `BASELINE_EFFECT` + `LATE_BACKDATED_NOT_IN_T0_BASELINE`; applied once post-baseline |
| `GV-PART-CONTRADICTION` | economically material `<E0` dengan `PRESENT_AT_P0_NO_BASELINE_EFFECT` | critical quarantine/STOP |
| `GV-PART-REFERENCE` | pre-`E0` parent/evidence tanpa economic effect tetapi live-linked | `REFERENCE_COPY`; never activity |
| `GV-PART-ARCHIVE` | terminal closed, no live link, no opening effect | `ARCHIVE_ONLY_DETAIL` + sufficient complement |
| `GV-PART-MALFORMED` | critical malformed time/type | `REJECT_QUARANTINED` |
| `GV-PART-AMBIGUOUS` | temporal ambiguity membuat exact+baseline sama-sama applicable | `REJECT_QUARANTINED`; registry invalid sampai amendment |
| `GV-PART-INVENTORY-ORACLE` | purchase `+10` represented baseline, sale ingestion-baru backdated `-4`, valid post-cutoff sale `-2` | final qty `4`; negative double-count `0` dan gap `8` fail |
| `GV-PART-HASH-DRIFT` | selection matrix merujuk registry digest berbeda atau table entry digest berubah | `SELECTION_MATRIX_*_HASH_MISMATCH` fail |
| `GV-PART-COMPLEMENT-INSUFFICIENT` | count/digest-only untuk table yang memerlukan row-level set-difference | `ARCHIVE_COMPLEMENT_INSUFFICIENT` fail |
| `GV-PART-ENV-SUBSTITUTION` | fixture envelope disajikan production | `SYNTHETIC_AS_PRODUCTION` fail |

### 16.4 Closure/resolver vectors

Minimum:

1. sale partial group missing payment allocation => `CLOSURE_GROUP_PARTIAL`;
2. return pre-`E0` menarik original sale/payment/movement/journal sesuai owner-approved returnable strategy; tanpa resolution artifact production STOP;
3. journal reversal/correction recursive chain complete;
4. cash session >14 hari open tetap selected state-at-`H`;
5. active opname straddler tanpa owner mode valid STOP;
6. attachment link `sale_document` TEXT `"001"` tidak coerce ke integer `1`; ambiguity quarantine;
7. unknown audit/attachment/fraud/journal reference type fail;
8. fraud review `previous_review_id` recursive chain hilang => partial failure;
9. polymorphic target archive-only hanya valid bila access contract explicit;
10. resolver target missing mandatory => critical quarantine.

## 17. Negative tests wajib

Minimum negative test matrix untuk implementation lane:

1. valid fixture registry pass parse/schema/canonicalization;
2. byte tamper registry/canonical bytes fail;
3. missing critical field/unknown critical field/wrong type fail;
4. duplicate JSON key/trailing newline/non-finite/negative zero fail;
5. schema descriptor unknown table/field/type/collation mismatch fail;
6. registry entry untuk table missing fail;
7. boundary kind/key columns mismatch fail;
8. `P0`/`H` role confusion fail;
9. business timestamp dibandingkan `H.utc` fail validation;
10. scalar global boundary fail;
11. exact-at-`E0` salah masuk baseline fail;
12. malformed/postdated/backdated matrix exact;
13. predicate unknown node/free-form SQL/type mismatch/nontermination fail;
14. closure partial sale/return/receivable/cash/opname/journal/fraud/attachment fail;
15. resolver unknown/missing/ambiguous/NULL policy violation fail;
16. exact+baseline ambiguity menghasilkan quarantine, bukan precedence guess;
17. partition overlap/gap/completeness mismatch fail;
18. baseline oracle row missing/extra/wrong order/digest mismatch fail;
19. oracle membership contradiction fail;
20. physically copied baseline/reference counted as hot exact activity fail;
21. inventory double-count `0` atau gap `8` fail;
22. inventory location/company conservation mismatch fail;
23. GL dimension reduction/mismatch fail;
24. clearing netted/direct-sale-lineage claim fail;
25. receivable negative outstanding/reversal excess/cancellation violation fail;
26. cash session partial/date-only selector fail;
27. opname `H0` diselesaikan dengan baseline `E0` fail;
28. fraud checkpoint false-advance fail;
29. registry hash boundary vs `_cf_session` vs projection mismatch fail;
30. selection matrix semantic projection/table-entry digest mismatch fail;
31. archive complement missing/insufficient/count/digest mismatch fail;
32. row-level complement required but absent fail;
33. fixture tagged rehearsal/production fail;
34. unknown enum/partition di consumer tanpa translation versioned fail;
35. critical quarantine nonzero pada production-shaped seal fail;
36. artifact valid hanya karena signature valid tetapi semantic recompute mismatch tetap fail.

## 18. Acceptance criteria untuk specification use

Specification ini dapat dipakai sebagai input implementation lane hanya bila implementation lane:

1. membaca reconciliation contract dan tidak memakai dokumen ini sebagai authority di atasnya;
2. membangun registry artifact canonical sesuai schema ini atau meminta amendment untuk delta yang ditemukan;
3. membuktikan exhaustive table coverage terhadap schema descriptor HEAD aktual;
4. membangun parser/validator/pure partition oracle/fixture harness dalam scope owner yang dibuka;
5. pass golden vectors dan negative tests section 16–17;
6. membuktikan hash equality dengan selection matrix generated WS-03d pada fixtures;
7. membuktikan archive-only complement sufficiency pada fixtures crossing;
8. tidak mengklaim production readiness tanpa WS-04 rehearsal dan owner gates lengkap.

Dokumen ini sendiri **tidak** menyatakan hal-hal di atas sudah ada. Ia hanya membuat semantics cukup exact untuk dieksekusi dan direview.

## 19. Open dependencies yang tidak diputuskan di sini

Semua berikut tetap open sesuai reconciliation/gate register dan tidak boleh diisi implementer:

- XG-01..XG-28 owner/implementation/operational/production gates yang relevan;
- ODG-COST/RET/OPN/CASH/FRD/CLR;
- numeric thresholds closure inflation, freeze budget, scale, memory, disk, final lock;
- signing key custody/witness/trust bundle operational evidence;
- runtime allocator/idempotency enforcement ownership;
- exact DB mutation/lineage migration authorization;
- production migration/cutover GO.

## 20. Ringkasan invariant tunggal

Registry valid hanya bila ia adalah deterministic, canonical, schema-bound, typed-boundary-bound semantic authority yang membuat setiap selective row pada `S_final` berada tepat satu dalam `CF-PARTITION-ENUM-V1`, dengan closure atomic lengkap, effect economically exactly-once, complement archive-only cukup untuk exact set-difference, dan hash binding yang sama lintas boundary/copy/projection. Semua ketidakpastian adalah quarantine/STOP, bukan interpretasi implementer.
