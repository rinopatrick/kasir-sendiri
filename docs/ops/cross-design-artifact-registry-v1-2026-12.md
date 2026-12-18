# Registry artifact lintas-desain v1 — amendment candidate R4

Tanggal: 2026-12  
Status: **amendment candidate; belum authoritative sampai owner review/ratification R4; bukan implementation authorization dan bukan production GO**

Registry ini adalah kandidat single source untuk identitas artifact lintas WS-01/WS-02/WS-03b/c/d/e dan chain EM6–EM10. Ia tidak menggantikan semantic authority domain masing-masing: partition/closure tetap `archive-cutoff-partition-closure-registry.v1`; selection executable tetap `copyforward-selection-matrix.v1`; report semantics tetap kontrak WS-03e. Registry ini hanya mengikat identitas, role, producer/consumer, binding, dan failure behavior artifact.

## 1. Model identitas yang exact

### 1.1 Separasi schema, role, filename, encoding, dan content id

1. `artifactSchema` adalah logical schema/version, tanpa suffix encoding atau filename. Contoh valid: `copyforward-row-partition-manifest.v1`. Contoh invalid sebagai schema: `copyforward-row-partition-manifest.v1.jsonl`, `baseline-artifact.v1`, path Windows/POSIX, basename tanpa version.
2. `artifactRole` adalah peran dalam chain, misalnya `boundary-manifest`, `baseline-artifact`, `row-partition-manifest`. Satu schema boleh dipakai pada lebih dari satu role hanya bila registry menyatakannya.
3. `canonicalFilename` adalah hint nama file/portable package, bukan identity. Suffix `.jsonl` hanya encoding transport untuk stream canonical JSONL dan tidak masuk `artifactSchema`.
4. `mediaType` wajib salah satu:
   - `application/vnd.kasirsendiri.canonical-json` untuk canonical JSON object;
   - `application/vnd.kasirsendiri.canonical-jsonl` untuk stream JSONL;
   - `application/octet-stream` hanya untuk byte artifact non-JSON yang registry daftar eksplisit.
5. `artifactContentId` adalah `sha256:<64 lowercase hex>` atas canonical logical payload **uncompressed**. Ia adalah derived identity yang disimpan pada reference/manifest/sidecar eksternal, **bukan field di dalam payload itu sendiri**; self-embedding digest dilarang karena circular. Kompresi gzip/zip adalah representasi transport derived dan digest byte transport disimpan terpisah bila dipakai.
6. `locatorHint`, drive letter, mount path, dan basename tidak authoritative. Collision nama file tidak pernah mengubah identity.

### 1.2 Canonical envelope umum

Artifact JSON/JSONL production/rehearsal memakai envelope logical berikut atau field equivalent yang dinyatakan baris registry:

```text
artifactSchema:string exact
artifactRole:string exact
artifactVersion:string exact
canonicalization:"kasir-sendiri-canonical-json-sha256-v1"
mediaType:"application/vnd.kasirsendiri.canonical-json|application/vnd.kasirsendiri.canonical-jsonl|application/octet-stream"
producer:{lane,toolVersion,gitCommit,buildDigest,createdUtcMicros}
environment:"fixture|rehearsal|production"
evidenceClass:"contract-fixture|readiness|production|diagnostic"
installationId:string|null
databaseInstanceId:string|null
snapshotBinding:object|null
signatureEnvelope:object|null
extensions:object optional namespaced
```

`CfHex32Prefixed` adalah `sha256:` plus 64 hex lowercase. Optional digest memakai tagged presence: field absent berarti tidak applicable; `null` berarti applicable tetapi belum tersedia hanya untuk state journal/transient yang registry izinkan. Production seal tidak boleh memiliki critical ref `null`.

Unknown critical field, unknown schema/version, duplicate JSON key, digest mismatch, wrong environment, wrong role, signature/domain mismatch, atau schema alias lama => fail-closed sebelum semantic evaluation.

### 1.3 Environment dan snapshot binding machine-checkable

Objek `snapshotBinding` wajib memakai field berikut bila applicable:

```text
installationId, databaseInstanceId, snapshotId, freezeIdentity,
incarnationId?, branchSequence?,
archiveByteDigest?, semanticSnapshotChecksum?, fraudPaymentInputDigest?,
schemaDescriptorRef/digest, boundaryManifestRef/digest?,
readOnlyProofRef/digest?, freezeReconciliationRef/digest?
```

Aturan substitution-negative:

1. `fixture` dan `rehearsal` tidak pernah valid sebagai production evidence walau signature valid.
2. Readiness evidence boleh memakai rehearsal production-shaped snapshot; ia tidak boleh mengisi field production seal, closure attestation, operational cutover, atau XG state `production-verified`.
3. Artifact production harus cocok pada installation/database/frozen snapshot/incarnation sesuai row matrix. Perbedaan satu field critical => substitution failure.
4. Byte-identical copy boleh dibuktikan lewat canonical database content identity, tetapi locator/path tidak menaikkan/menurunkan environment.
5. Synthetic signed fixtures hanya `evidenceClass=contract-fixture`; label ini tidak dapat dipromosikan tanpa artifact baru.

## 2. Hard input/output artifact matrix lintas-desain

Tabel berikut adalah minimum wajib. `P` berarti producer; `C` consumer/verifier; `HIN` hard input untuk downstream production-shaped chain; `HOUT` hard output yang wajib survive cleanup. Semua digest binding critical bersifat fail-closed bila absent/mismatch.

Dalam kolom role, shorthand `JSON` berarti media type exact `application/vnd.kasirsendiri.canonical-json`; shorthand `JSONL` berarti `application/vnd.kasirsendiri.canonical-jsonl`. Bila filename ditulis hanya `.json` atau `.jsonl`, canonical filename default adalah `<artifactSchema>.json` atau `<artifactSchema>.jsonl`. Filename explicit yang berbeda tetap hint transport dan tidak mengubah schema identity.

### 2.1 Boundary/archive/owner evidence

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `archive-cutoff-partition-closure-registry.v1` | semantic-registry / `partition-closure-registry.v1.json` JSON | WS-03b/c → WS-03d/e, EM6 boundary verifier bila mode boundary-aware | schema descriptor, canonicalization suite, table/resolver/closure/effect rule digests | unknown version/hash mismatch STOP |
| `archive-cutoff-schema-descriptor.v1` | schema-descriptor / `.json` JSON | WS-03b/c → semua lane | source/target/final inventory hashes, migration chain digest | drift critical STOP |
| `archive-cutoff-canonicalization-suite.v1` | canonicalization-suite / `.json` JSON | WS-03b/c → generator/verifier | golden vector ids/bytes/digests | vector fail STOP |
| `archive-cutoff-timezone-compilation.v1` | temporal-compilation / `.json` JSON | cutoff compiler → boundary/baseline/report | policy input, output `E0/E0Utc/B0`, tzdb/compiler digests | non-midnight invalid scope STOP |
| `archive-cutoff-freeze-reconciliation.v1` | freeze-reconciliation / `.json` JSON | WS-03b/c → manifest/verifier | fencing, per-table universe, file digests, `H` refs | writer/universe mismatch STOP |
| `archive-cutoff-key-idempotency-registry.v1` | key-idempotency-registry / `.jsonl` JSONL | WS-03b/c → WS-03d/runtime allocator gate | full source key coverage incl archive-only, boundary universe digest | key reuse/coverage gap STOP |
| `archive-cutoff-fraud-closure-registry.v1` | fraud-closure-registry / `.json` JSON | WS-03b/c → manifest/fraud gate | input highwaters/digests, scan mode | coverage fail STOP |
| `archive-cutoff-tail-measurement.v1` | closure-tail-measurement / `.json` JSON | WS-03b/c → owner packet/manifest | parameter `E0/H`, counts/digests/witness | absent production STOP |
| `archive-cutoff-archive-seal.v1` | archive-seal / `.json` JSON | WS-03b/c → chain | archive byte/semantic/schema identity, trust refs | byte mutation STOP |
| `archive-cutoff-boundary-manifest.v1` | boundary-manifest / `.json` JSON | WS-03b/c → all downstream | `E0/P0/H`, registry/schema/key/baseline/projection validation refs, signature envelope | wrong env/signature/missing critical ref STOP |
| `archive-cutover-closure-attestation.v1` | closure-attestation / `.json` JSON | WS-03b/c after chain → owner/runtime/audit | pre/post chain digests, exact genesis, EM6/EM7/first write evidence | chain discontinuity STOP |
| `archive-cutoff-trust-bundle.v1` | trust-bundle external input / `.json` JSON | owner custody → verifier | key epoch/fingerprint/custody/witness evidence | untrusted/unwitnessed key STOP |

### 2.2 Baseline, cost proof, ordering, dan effect algebra

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `copyforward-baseline-artifact.v1` | baseline-artifact HOUT / `.json` JSON | WS-03c → WS-03d/e, EM6 boundary verifier | `economicCutoffE0`, `baselineInputBoundaryP0`, oracle refs, effect algebra ref, grain digests, source boundary refs, cost reconstruction ref | missing oracle/grain/digest STOP |
| `copyforward-baseline-input-boundary-proof.v1` | baseline-input-boundary-proof HOUT / `.json` JSON | WS-03c → baseline builder/WS-03d/boundary verifier | derivation mode, `P0` typed vector, equality-to-`H` exact, writer-stop/fencing refs, ingestion evidence/digests, owner decision ref when required | unsigned/inferred/non-recomputable `P0` STOP |
| `copyforward-baseline-membership-oracle-manifest.v1` | baseline-oracle-manifest HOUT / `.json` JSON | WS-03c → WS-03d/e/verifier | typed `P0`, row stream count/bytes/digests, ordering proof, signature | stream mismatch STOP |
| `copyforward-baseline-membership-oracle-rows.v1` | baseline-oracle-rows HOUT / `.jsonl` JSONL | WS-03c → WS-03d/e/verifier | one row per typed universe `P0`, canonical key ordering, source row digest | absence ambiguity STOP |
| `copyforward-movement-ordering-proof.v1` | movement-ordering-proof HOUT / `.json` JSON | WS-03c → WS-03d/e | ordering family/version, input universe digest, economic/knowledge derivation refs, tie-break proof | insufficient derivation evidence STOP/owner gate |
| `copyforward-effect-algebra.v1` | effect-algebra HOUT / `.json` JSON | WS-03c/domain owner → WS-03d/e/EM7/verifier | per-family/version rules, signed effect AST/DSL digest | unknown effect rule STOP |
| `movement-cost-reconstruction-proof.v1` | cost-reconstruction-proof HOUT / `.json` JSON | WS-01 tool → WS-03c baseline/EM6/owner packet | full-history scan binding, correction artifact hash/null, per-row proof digest, journal corroboration digest, replay algorithm version | correction/proof mismatch STOP |
| `movement_cost_owner_corrections` | owner-correction input / `.json` JSON | owner+WS-01 tool → EM6/WS-03c proof | envelope installation/schema/app/backup/window, per-row reconstruction hash | invalid/unused correction STOP |

`movement_cost_owner_corrections` adalah artifact kind existing EM6 envelope dan sengaja belum mengikuti pola `*.v1`; registry mempertahankan spelling itu untuk compatibility v1. Consumer baru wajib menerima exact kind ini dan tidak menggantinya dengan spelling alternatif. Demikian pula `em6-input-inventory/v1`, `em6-conversion-spec/v1`, dan `em6-execution-contract/v1` mempertahankan slash-form algorithm/schema spelling authoritative EM6; registry tidak menormalisasikannya menjadi dot-form.

### 2.3 Copy-forward planning/control/copy artifacts

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `copyforward-selection-matrix.v1` | selection-matrix HOUT / `.json` JSON | WS-03d generator → executor/verifier/bridge | schema binding, `E0/P0/H`, 111-table entries, predicate AST, fixture ids, registry digest | free-form predicate/unknown table STOP |
| `copyforward-resolver-inventory.v1` | resolver-inventory HOUT / `.json` JSON | WS-03d generated scan → planner/verifier/bridge | HEAD static scan digest, snapshot distinct-value digest, resolver rule digests | unknown reference type STOP |
| `copyforward-mutable-selective-matrix.v1` | mutable-matrix HOUT / `.json` JSON | WS-03d generator → reconcile/verifier | key, mutable/immutable columns, transitions, fixture ids, version | immutable drift overwrite forbidden; STOP |
| `copyforward-dependency-graph.v1` | dependency-graph HOUT / `.json` JSON | WS-03d planner → executor/verifier | node/edge digest, topological levels, cycle certificate, self-edge ordering proof | waves-only proof invalid STOP |
| `copyforward-closure-plan.v1` | closure-plan HOUT / `.json` JSON | WS-03d planner → copy planner/verifier/session | selection matrix digest, closure fixpoint digest, inclusion/exclusion proof, dependency graph ref | closure/session mismatch STOP |
| `copyforward-copy-plan.v1` | copy-plan HOUT / `.json` JSON | WS-03d planner → executor/verifier/session | closure plan digest, batch/key ranges, copy units, attachment plan refs, topological order digest | plan/session mismatch STOP |
| `copyforward-schema-inventory.v1` | schema-inventory HOUT / `.json` JSON | WS-03d/WS-03b/c → all | migration-load hash, expected-final hash, object SQL digests, trigger proof | schema ambiguity STOP |
| `copyforward-row-partition-manifest.v1` | row-partition-summary HOUT / `.json` JSON | WS-03d → EM6/EM7/bridge/reports/verifier | summary/count/digest per partition, rows-stream digest, baseline/complement binding, partition enum version, signature | downstream full-table interpretation STOP |
| `copyforward-row-partition-rows.v1` | row-partition-rows HOUT / `.jsonl` JSONL | WS-03d → EM6/EM7/bridge/reports/verifier | exactly one line per copied row; canonical key, partition/reason, baseline membership ref, source row digest | missing/extra row or key mismatch STOP |
| `copyforward-logical-lineage-companion.v1` | logical-lineage-companion HOUT / `.jsonl` JSONL | WS-03d → bridge/reports/audit | one-to-one reconcile with row partition rows stream; logical/original/copy identity | missing/extra lineage STOP |
| `copyforward-movement-ordinal-manifest.v1` | movement-ordinal-summary HOUT / `.json` JSON | WS-03d finalizer → inventory/kartu stok/opname/allocator/bridge | ordering proof ref, rows-stream digest, dense count/highwater `N`, key/highwater binding, signature | gap/collision/allocator mismatch STOP |
| `copyforward-movement-ordinal-rows.v1` | movement-ordinal-rows HOUT / `.jsonl` JSONL | WS-03d finalizer → inventory/kartu stok/opname/allocator/bridge | canonical movement key→ordinal dense `1..N`, ordered stream digest | gap/collision/missing mapping STOP |
| `copyforward-archive-only-complement.v1` | archive-only-complement HOUT / `.json` JSON | WS-03d → projection/verifier | counts/key digests/completeness equation/proof level per table | aggregate substitution insufficient STOP |
| `copyforward-archive-only-complement-keys.v1` | complement-key-stream conditional HOUT / `.jsonl` JSONL | WS-03d → projection/verifier | row-key stream when `ROW_KEY_STREAM` required | absent required stream STOP |
| `copyforward-key-highwater-manifest.v1` | key-highwater-manifest HOUT / `.jsonl` JSONL | WS-03d → runtime allocator/final migration | typed highwaters, sqlite_sequence evidence, archive tail, membership digests | first-write proof absent STOP |
| `copyforward-idempotency-registry.v1` | idempotency-registry HOUT / `.jsonl` JSONL | WS-03d → runtime/final migration/verifier | unique/business/idempotency key coverage incl archive-only | collision surface missing STOP |
| `copyforward-attachment-manifest.v1` | attachment-manifest HOUT / `.jsonl` JSONL | WS-03d → bridge/runtime/verifier | scan/copy/fence evidence, byte digests, quarantine resolution | scan mismatch/missing bytes STOP |
| `copyforward-scale-profile.v1` | scale-profile evidence / `.json` JSON | WS-03d harness → owner/rehearsal gate | input/output histograms, seed, hardware/env metrics | fixture substitution STOP |
| `copyforward-finalization-journal.v1` | finalization-journal HOUT / `.jsonl` JSONL | WS-03d finalizer → recovery/verifier/closure | monotonic hash chain, fsync evidence, state transitions | corrupt/truncated chain STOP |
| `copyforward-control-export.v1` | control-export HOUT / `.jsonl` JSONL | WS-03d finalizer → recovery/verifier/closure | ordered `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate`, per-row/per-table digests | missing table/row digest STOP |
| `copyforward-control-plane-predrop-digest.v1` | control-predrop-digest HOUT / `.json` JSON | WS-03d finalizer → recovery/verifier | independent streaming digest before `_cf_*` drop, export digest equality | post-drop proof absent STOP |
| `copyforward-sealed-target-evidence-manifest.v1` | sealed-target-evidence HOUT / `.json` JSON | WS-03d finalizer → EM6/EM7/closure | target final content hash, control export/journal/partition/key/schema/attachment refs, signature | target write after hash invalidates seal |

### 2.4 EM6/EM7/EM10, genesis, bridge, reports, XG

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `em6-input-inventory/v1` | em6-input-inventory HOUT / `input-inventory.json` JSON | EM6 → EM6 verifier/closure/boundary verifier | installation/content identity, schema/app/conversion, semantic snapshot/fraud/cost correction, runtime/SQLite, algorithm labels; `boundaryModel` mode field | unknown algorithm/input substitution STOP |
| `em6-input-inventory/v2` | conditional boundary-aware input inventory / `input-inventory.json` JSON | EM6 boundary-aware → EM6 verifier/closure/partition gates | seluruh binding v1 plus boundary manifest, baseline artifact, row partition, selection matrix, complement, effect algebra digests | hanya valid setelah ODG-EM6-01 memilih boundary-aware; absent boundary refs STOP |
| `em6-conversion-spec/v1` | conversion-spec HOUT / `conversion-spec.json` JSON | EM6 → verifier | logical ALL_COLUMNS order, raw/effective mutability, correction semantics version | raw-only hash insufficient STOP |
| `em6-execution-contract/v1` | execution-contract HOUT / `execution-contract.json` JSON | EM6 → verifier/closure | data/execution binding, window/backup/drill/fencing evidence | renewal without evidence STOP |
| `em6-evidence-manifest.v1` | em6-evidence-manifest HOUT / `.json` JSON | EM6 → EM7/closure/verifier | chunk count/sequence/chain, payload digest, input inventory/sidecar hashes | missing/chunk discontinuity STOP |
| `copyforward-partition-verifier.v1` | partition-verifier conditional HOUT / `.json` JSON | downstream boundary verifier → EM7/closure when EM6 partition-agnostic | row partition, baseline, complement, effect algebra, target copy digests; exact equations and verdict | absent in partition-agnostic mode or equation mismatch STOP |
| `em7-accepted-report.v1` | em7-accepted-report HOUT / `.json` JSON | EM7 → EM8/EM9/EM10/closure | EM6 report hash lock, rebuild/evidence digest | hash mismatch STOP |
| `em10-retirement-evidence.v1` | em10-retirement-evidence HOUT / `.json` JSON | EM10 → genesis binding/closure | exact readiness/cost completeness/staging retention evidence | premature drop/ readiness fail STOP |
| `exact-genesis-binding.v1` | exact-genesis-binding HOUT / `.json` JSON | final migration chain before first write → bridge/runtime/closure | boundary, row partition, baseline, ordinal, schema, EM6/EM7/EM10/control export/target digests, environment/incarnation | binding absent/mismatch before first write STOP |
| `bridge-readiness-evidence.v1` | bridge-readiness evidence / `.json` JSON | WS-03e rehearsal harness → pre-signing validation | rehearsal env, production-shaped snapshot id, projection/router/report coverage digests, artifact contract versions | rehearsal-as-production substitution STOP |
| `bridge-production-evidence.v1` | bridge-production evidence / `.json` JSON | WS-03e production run → operational cutover/closure | production frozen snapshot/copy/partition/baseline/projection/report digests | absent before operational cutover STOP |
| `report-constraint-proof.v1` | report-constraint-proof HOUT / `.json` JSON | WS-03e generator → router/verifier/bridge evidence | endpoint/filter binding, closed AST, proof/version/digest, negative test ids | default exact/archive-only without proof forbidden |
| `federated-projection-manifest.v1` | projection-manifest HOUT / `.json` JSON | WS-03e projection builder → router/verifier | projection artifact content id, completeness/set-difference digest, partition/lineage/ordinal refs | projection incomplete STOP |
| `federated-report-coverage-evidence.v1` | report-coverage evidence / `.json` JSON | WS-03e harness → boundary/cutover gates | endpoint matrix, fixture ids, oracle digests, environment | report-family missing STOP |
| `xg-closure-matrix.v1` | XG closure matrix HOUT / `.json` JSON | program integrator → owner packet/implementation dispatch/closure | gate ids, applicability, decision refs, artifact/test/rehearsal/production evidence refs, evidence state | `resolved-doc` cannot satisfy production evidence |
| `xg-closure-evidence-bundle.v1` | XG evidence bundle HOUT / `.json` JSON | program integrator → owner/closure | matrix digest plus artifact ids/digests/witness/environment | absent bundle blocks XG-28 |

## 3. Namespace literal yang tidak boleh type-confused

1. Migration partition authoritative tetap exact: `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED`.
2. Report route classification authoritative berada di namespace berbeda: `REPORT_ROUTE_ARCHIVE_ONLY`, `REPORT_ROUTE_EXACT_ONLY`, `REPORT_ROUTE_CROSSING`. Jika compatibility UI/wire lama memakai literal pendek `ARCHIVE_ONLY|EXACT_ONLY|CROSSING`, field name wajib `reportRoute` atau `classification`, bukan `partition`.
3. Bridge visibility labels `COPY_FORWARD_ACTIVITY`, `ARCHIVE_ONLY`, `QUARANTINED` hanya compatibility/read-model dan wajib dibungkus object `{visibilityLabel, translationMapVersion}`; literal itu tidak valid pada field `partition`.
4. Negative tests wajib membuktikan JSON/DDL/API yang menaruh `ARCHIVE_ONLY` pada `partition` atau `ARCHIVE_ONLY_DETAIL` pada `reportRoute` ditolak sebagai type confusion.

## 4. Completeness proof level archive-only

`copyforward-archive-only-complement.v1` wajib menyimpan per table/report-family:

```text
completenessProofLevel = ROW_KEY_STREAM | AGGREGATE_DIGEST_SUFFICIENT | NOT_REPORT_RELEVANT
rowKeyStreamRef?:artifactRef
setDifferenceEquationRef:string
orderingVersion:string
count, canonicalKeyDigest, canonicalRowDigest?, firstKey?, lastKey?, typedBoundaryRef
```

Aturan exact:

1. `ROW_KEY_STREAM` wajib bila report/projection perlu row-level derivation, dedupe logical identity, audit lineage, movement/journal/receivable/clearing/opname reconstruction, atau negative substitution test tidak dapat dibuktikan dari aggregate.
2. `AGGREGATE_DIGEST_SUFFICIENT` hanya untuk terminal evidence yang registry nyatakan non-report-relevant atau hanya aggregate-count relevant, tanpa reverse lookup operational/report detail.
3. `NOT_REPORT_RELEVANT` tetap memerlukan count/key digest untuk completeness partition tetapi tidak menjadi serving universe projection.
4. Set difference wajib membuktikan: `archiveUniverse(table,H) - copiedRows(table,rowPartitionManifest) == archiveOnlyRows(table,complementProof)` dengan count dan canonical key digest cocok; ordering digest memakai canonical key ordering, bukan insertion order.
5. Negative substitution wajib mengganti aggregate-only dengan row-key requirement dan sebaliknya; verifier harus fail.

## 5. Evidence states dan environment promotion

Evidence state machine untuk artifact/gate:

```text
unresolved -> resolved-doc -> implemented -> rehearsed -> production-verified
                                               \-> not-applicable-approved
```

1. `resolved-doc` berarti dokumen/schema ada; tidak membuktikan code.
2. `implemented` memerlukan test ids di HEAD implementation dan artifact contract fixture.
3. `rehearsed` memerlukan rehearsal production-shaped evidence id dan environment `rehearsal`.
4. `production-verified` memerlukan production evidence id, production snapshot binding, owner witness, dan closure references.
5. `not-applicable-approved` memerlukan owner decision ref, scope exact, reason code, dan negative proof bahwa gate memang tidak applicable. Ia bukan escape hatch “relevant”.

Tidak ada auto-promotion. Evidence pada environment lebih rendah tidak pernah mengisi state lebih tinggi.

## 6. Compatibility dan versioning

1. Major semantic/digest/canonicalization change => schema version baru dan consumer lama reject.
2. Minor additive hanya field non-critical dalam `extensions.x.*`; consumer v1 boleh reject.
3. Schema alias lama adalah input translation-only bila mapping eksplisit ada; artifact baru tidak boleh menulis alias.
4. Registry sendiri memakai schema logical `cross-design-artifact-registry.v1`. Perubahan entry critical adalah major amendment dan memerlukan owner ratification ulang.
5. Registry tidak membuat artifact implementation ada; ia hanya kontrak yang harus dibuktikan lane implementation/rehearsal/production.

## 7. Golden vectors minimum registry

Golden vector positive/negative wajib dibuat saat implementation lane dibuka, meliputi: schema valid, `.jsonl` suffix pada `artifactSchema` reject, `baseline-artifact.v1` alias reject, wrong role, wrong environment, fixture-as-production reject, missing snapshot binding, optional digest absent-vs-null confusion, compressed bytes mistaken for logical payload digest, basename collision, type confusion partition/reportRoute, ordinal manifest gap, complement substitution, dan evidence-state illegal promotion.
