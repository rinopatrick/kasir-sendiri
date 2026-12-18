# Registry artifact lintas-desain v1 — amendment candidate R4

Tanggal: 2026-12  
Status: **amendment candidate; belum authoritative sampai owner review/ratification R4; bukan implementation authorization dan bukan production GO**

Registry ini adalah kandidat single source untuk identitas artifact lintas WS-01/WS-02/WS-03b/c/d/e, chain EM6–EM10, exact federation lineage migration XG-22, dan signing/trust custody XG-25. Ia tidak menggantikan semantic authority domain masing-masing: partition/closure tetap `archive-cutoff-partition-closure-registry.v1`; selection executable tetap `copyforward-selection-matrix.v1`; report semantics tetap kontrak WS-03e; lineage/installer semantics tetap kontrak XG-22; custody/witness semantics tetap runbook XG-25. Registry ini hanya mengikat identitas, role, producer/consumer, binding, dan failure behavior artifact.

Integration context update: `docs/ops/exact-lineage-migration-design-2026-12.md` dan `docs/ops/signing-trust-custody-runbook-2026-12.md` sudah terintegrasi di main repo setelah base lane ini. Steering final dan refresh terakhir menunjukkan `integrate/keeper` telah bergerak ke WS-01 remediated streaming contract, partition registry blocked candidate, WS-04 rehearsal contract, EM7+ whitespace/scale contract cleanup, artifact CAS/retention correction, serta remediasi implementation-exact signing/trust custody evidence contract. Registry candidate ini mendaftarkan/mengoordinasikan family XG-22/XG-25 di section 2.5–2.6, memperketat WS-01 owner-correction identity di section 2.2, dan mendaftarkan tiga artifact WS-04 yang mempunyai schema exact di section 2.7. Karena owner packet, artifact CAS, WS-04 non-exact schemas, partition generated registry, EM7+ proposal formats, exact-lineage, custody, dan family correction-scoped lain masih subject hard gates/owner ratification, tidak ada row di sini yang boleh dibaca sebagai settled implementation authority sebelum owner/independent ratification.

## 0A. Currency/invalidation machine contract

Registry ini menyatakan point-in-time integration inspection dalam JSON machine-readable berikut. Block ini bukan owner decision dan bukan artifact authority baru; ia adalah staleness guard yang wajib dievaluasi consumer/ratifier sebelum memakai registry sebagai authority.

```json
{
  "schema": "cross-design-artifact-registry-currency.v1",
  "registryCandidateId": "ws03-r4-cross-design-artifact-registry-v1",
  "authorityState": "amendment-candidate-not-authoritative",
  "observedIntegrationBranch": "integrate/keeper",
  "observedIntegrationCommit": "bf9a3f62a2c5d0dba1013c8f339547a642cd7f30",
  "normalizedCoordinationFamilies": [
    "pre-existing R4 cross-design artifact rows",
    "XG-22 exact federation lineage/migration artifact family",
    "XG-25 signing/trust custody artifact family",
    "WS-01 movement_cost_owner_corrections artifact wire identity only; eligibility/precedence semantics pending round-3 correction",
    "WS-04 exact schema artifacts: ws04-rehearsal-run-manifest.v1, ws04-rehearsal-deviation-log.v1, ws04-report-oracle-reconciliation.v1"
  ],
  "integratedButNotNormalizedFamilies": [
    "artifact CAS/retention copy, restore, verification, relocation, retention, and destruction artifact schemas",
    "EM7+ proposal artifact formats pending owner supplemental gates and artifact-specific amendment",
    "owner packet R4 machine closure artifacts and forthcoming EM7+ supplemental gates amendment",
    "independent negative-drill-report artifact schema beyond evidenceRef entries in verification reports",
    "partition generated machine registry entries and final selection-matrix tableBindings shape",
    "WS-04 measurement, failure/quarantine, custody closure, destruction, owner packet addendum, and other artifact roles without exact schema versions in the integrated design",
    "WS-01 runtime API/workspace/accessor implementation contract details that are not artifact schemas",
    "WS-01 owner-correction eligibility/exact-existing precedence semantics pending integrated round-3 correction"
  ],
  "invalidationTriggers": [
    "any observedUpstreamDocuments sha256 differs on integrate/keeper before ratification",
    "a new correction, remediation, or supplemental-gate document affecting any normalized or not-normalized family lands after observedIntegrationCommit",
    "owner packet R4, trust remediation, artifact CAS, partition registry, WS-04, WS-01, or EM7+ artifact/schema semantics change after this candidate",
    "a consumer needs an artifact family listed in integratedButNotNormalizedFamilies"
  ],
  "consumerRule": "If any invalidationTrigger is true, treat this registry as stale/non-authoritative for the affected family and fail closed until a refreshed registry amendment is reviewed and ratified.",
  "nonAuthorityRule": "Even when no invalidationTrigger is true, this registry remains an amendment candidate and is never implementation authorization, implementation readiness, owner approval, production GO, or operational cutover GO.",
  "upstreamDocumentDigestAlgorithm": "sha256-over-git-blob-bytes",
  "observedUpstreamDocuments": [
    {
      "path": "docs/ops/exact-lineage-migration-design-2026-12.md",
      "sha256": "992ddb39e80e49cf72c36eceabea6586d784e1851f41b3fc1e15e1fc51980689"
    },
    {
      "path": "docs/reviews/exact-lineage-contract-r1-2026-12.md",
      "sha256": "5e9d18c556209137f32975ad953033a2492176c17f0c0bc97cd42bfd25d38a6f"
    },
    {
      "path": "docs/ops/signing-trust-custody-runbook-2026-12.md",
      "sha256": "16dabed3ceece4387965e134835de0f4f5e1e44886730d90dd933ef7a853dbe6"
    },
    {
      "path": "docs/reviews/signing-trust-custody-r1-2026-12.md",
      "sha256": "1106d138cc5a163a36b8006c9d78fe091664660ac440045727c0392cd14fd2ea"
    },
    {
      "path": "docs/ops/ws01-scale-cost-fix-design-2026-12.md",
      "sha256": "25781e0e9cc49c9694ff2c871f52876961dfdb9e9d7c7d757030e50bcacfc2e1"
    },
    {
      "path": "docs/reviews/ws01-streaming-contract-r1-2026-12.md",
      "sha256": "be4cf500b7620ea8117c2b1d916f51c44dac535025fd37a326492ff559ed4d7e"
    },
    {
      "path": "docs/ops/em6-streaming-redesign-2026-12.md",
      "sha256": "ba5daf774b1bb2ff7985f8ac654ce2902f54bcff03409a7f7367c197e076b256"
    },
    {
      "path": "docs/ops/ws04-production-copy-rehearsal-design-2026-12.md",
      "sha256": "a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340"
    },
    {
      "path": "docs/reviews/ws04-rehearsal-contract-r1-2026-12.md",
      "sha256": "75f7b338bb40458398efbf54210b5e98a8a1c4b1fbc01dc2d327b450b3d7758d"
    },
    {
      "path": "docs/ops/partition-closure-registry-executable-spec-2026-12.md",
      "sha256": "d10ea4f08880f0d9244c944b37a052d9e9dc17be48d77f8acdd14f76df8ddf0e"
    },
    {
      "path": "docs/reviews/partition-registry-spec-r1-2026-12.md",
      "sha256": "79a1f0888f4ce6389a06805191ba0d2116dc10e366009cf99a3e1c3fdf2ae014"
    },
    {
      "path": "docs/ops/em7plus-scale-redesign-2026-12.md",
      "sha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54"
    },
    {
      "path": "docs/reviews/em7plus-scale-contract-r1-2026-12.md",
      "sha256": "770615893c2398ab833e3847868ae20c6f59e48e6886d74a0fb3a5579fceff5f"
    },
    {
      "path": "docs/ops/artifact-cas-retention-contract-2026-12.md",
      "sha256": "02ed6a26a523fcad5cfe1fed25b3ea6a1f27b7f4b82e133da21cd0f893af4576"
    },
    {
      "path": "docs/reviews/artifact-cas-retention-r1-2026-12.md",
      "sha256": "cb06c536031815069d8d216c14175198f293553ac9cc019dabb0618c82eb27bc"
    },
    {
      "path": "docs/reviews/owner-packet-r4-2026-12.md",
      "sha256": "1f2907765bdd210cd2f47021043a40c2dfd8740372d7d63d07c01a332d714890"
    },
    {
      "path": "docs/reviews/migration-test-contract-coverage-2026-12.md",
      "sha256": "7f302bd1660d72b9c136b8b0c029a14ab2a75c5628ba71602259c7aac8a1e055"
    }
  ]
}
```

Rule normative: consumer implementation tidak boleh hanya membaca heading dokumen. Ia wajib memparse block ini atau machine-generated descendant yang diratifikasi, membandingkan integration anchor sebagai provenance, digest setiap `observedUpstreamDocuments`, dan trigger yang applicable, lalu fail-closed bila registry stale untuk artifact family yang diminta. Commit branch boleh bergerak karena status/merge metadata tanpa membuat registry stale bila seluruh digest dokumen observed tetap sama dan tidak ada trigger lain; perubahan salah satu digest dokumen atau kedatangan amendment baru yang menyentuh family terkait membuat registry stale untuk family itu. Ratifier boleh memutuskan refresh model berbeda, tetapi hanya melalui amendment versioned; agent tidak boleh diam-diam memperbarui commit anchor/digest manifest tanpa review.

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

Unknown critical field, unknown schema/version, duplicate JSON key, digest mismatch, wrong environment, wrong role, signature/domain mismatch, wrong canonicalization domain, atau schema alias lama => fail-closed sebelum semantic evaluation.

`canonicalization` pada envelope/row matrix adalah authority. Shorthand media type hanya menyatakan JSON vs JSONL vs bytes; ia tidak menyatakan dialect canonicalization. Default dialect registry adalah `kasir-sendiri-canonical-json-sha256-v1`, kecuali row family yang eksplisit override. Exact federation artifacts memakai `report-federation-canonical-json-sha256-v1` untuk semantic payload/envelope; upstream boundary/copy-forward bytes tetap diverifikasi memakai boundary canonicalization. Verifier tidak boleh merecompute satu artifact dengan dialect lain lalu menyamakan digest.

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
| `movement_cost_owner_corrections` | owner-correction input / `.json` JSON | owner+WS-01 evidence tool → EM6 input inventory/scan, WS-01/WS-02 workspace/accessor, WS-03c proof | `formatVersion=1`, validation rules `movement-cost-owner-corrections-validation/v1`, canonical byte label `movement-cost-owner-corrections-artifact-json/v1`, installation/schema/app/backup/execution-window/owner-decision bindings, corrections numeric-ascending unique movementId, per-row reconstruction evidence hash, `artifactContentHash` sha256 atas raw canonical bytes, max 1 MiB | noncanonical/unknown field/hash mismatch/unsorted/duplicate/wrong item/unknown movement/unused correction STOP |

`movement_cost_owner_corrections` adalah artifact kind existing EM6 envelope dan sengaja belum mengikuti pola `*.v1`; registry mempertahankan spelling itu untuk compatibility v1. Consumer baru wajib menerima exact kind ini dan tidak menggantinya dengan spelling alternatif. Canonicalization row ini override default registry ke label artifact WS-01 `movement-cost-owner-corrections-artifact-json/v1`; label itu kompatibel untuk plain JSON dengan canonical small-object EM6 tetapi bukan root binding object `em6-canonical-json-small/v1` dan bukan license untuk total `ReadonlyMap` production. Artifact ini **tidak** memakai generic registry envelope section 1.2: `artifactKind=movement_cost_owner_corrections` adalah identity wire, `formatVersion=1` adalah version wire, dan label canonicalization adalah contract external, bukan field payload. Menyuntikkan `artifactSchema`, `artifactRole`, `artifactVersion`, `canonicalization`, `mediaType`, `producer`, `environment`, `evidenceClass`, atau field registry-envelope lain ke file artifact adalah `artifact_unknown_field`/invalid. Environment/evidence class dan producer binding harus dibawa oleh `ExactMoneyArtifactReference`, EM6 input inventory/execution evidence, atau wrapper custody eksternal; mereka tidak boleh mengubah canonical payload WS-01. Integration defect note: pada final inspection `integrate/keeper`, conveyor status mencatat WS-01 correction round-3 masih pending untuk eligibility/precedence rows yang sudah mempunyai physical exact cost (`unit_cost_minor IS NOT NULL`) versus deterministic baseline `rejected`, plus pelabelan vector int64. Parent validation kemudian menegaskan defect itu valid dan arah koreksi yang diminta adalah fail-closed immutability guard `movement_already_exact`/canonical equivalent untuk `unit_cost_minor IS NOT NULL`, tetapi koreksi itu belum terintegrasi sebagai contract. Registry ini **tidak** menyelesaikan defect itu, tidak memilih literal failure final, dan tidak menganggap semantic eligibility WS-01 final. Row `movement_cost_owner_corrections` di atas hanya coordination candidate untuk artifact wire identity/canonical bytes/hash/order/sparse-provenance/failure naming; consumer atau Lane 28 tidak boleh menganggap precedence/eligibility correction semantics authoritative sampai round-3 correction terintegrasi, direview, dan diratifikasi. Bila round-3 mengubah artifact bytes/validationRulesVersion/failure codes, row ini menjadi stale untuk family WS-01 sesuai section 0A. Demikian pula `em6-input-inventory/v1`, `em6-conversion-spec/v1`, dan `em6-execution-contract/v1` mempertahankan slash-form algorithm/schema spelling authoritative EM6; registry tidak menormalisasikannya menjadi dot-form.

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
| `bridge-readiness-evidence.v1` | bridge-readiness evidence / `.json` JSON | WS-03e rehearsal harness → pre-signing validation | rehearsal env, production-shaped snapshot id, projection/router/report coverage digests, artifact contract versions | rehearsal-as-production substitution STOP |
| `bridge-production-evidence.v1` | bridge-production evidence / `.json` JSON | WS-03e production run → operational cutover/closure | production frozen snapshot/copy/partition/baseline/projection/report digests | absent before operational cutover STOP |
| `report-constraint-proof.v1` | report-constraint-proof HOUT / `.json` JSON | WS-03e generator → router/verifier/bridge evidence | endpoint/filter binding, closed AST, proof/version/digest, negative test ids | default exact/archive-only without proof forbidden |
| `federated-projection-manifest.v1` | projection-manifest HOUT / `.json` JSON | WS-03e projection builder → router/verifier | projection artifact content id, completeness/set-difference digest, partition/lineage/ordinal refs | projection incomplete STOP |
| `federated-report-coverage-evidence.v1` | report-coverage evidence / `.json` JSON | WS-03e harness → boundary/cutover gates | endpoint matrix, fixture ids, oracle digests, environment | report-family missing STOP |
| `xg-closure-matrix.v1` | XG closure matrix HOUT / `.json` JSON | program integrator → owner packet/implementation dispatch/closure | gate ids, applicability, decision refs, artifact/test/rehearsal/production evidence refs, evidence state | `resolved-doc` cannot satisfy production evidence |
| `xg-closure-evidence-bundle.v1` | XG evidence bundle HOUT / `.json` JSON | program integrator → owner/closure | matrix digest plus artifact ids/digests/witness/environment | absent bundle blocks XG-28 |


### 2.5 Exact federation lineage/migration artifacts XG-22

Rows berikut mendaftarkan artifact family yang diperkenalkan `docs/ops/exact-lineage-migration-design-2026-12.md`. Semantic detail installer/DDL/oracle tetap milik dokumen XG-22; registry hanya mengikat identity dan coordination. Payload/envelope family ini memakai `report-federation-canonical-json-sha256-v1`, bukan boundary canonicalization. `artifactContentId` logical tetap `sha256:<payloadSha256>`; `payloadSha256` sendiri lowercase hex 64 atas canonical payload. Wrapper/container transport tidak pernah menjadi payload identity.

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `exact-federation-writepath-registry.v1` | writepath-registry HIN/HOUT / `.json` JSON + exact envelope | exact runtime/migration lane setelah owner scope → migration installer/runtime writers/oracle/bridge | schema/algorithm/environment/installation/implementation commit, write-path coverage universe, action→redaction-class registry, runtime-installed registry digest | absent/unknown write/table/digest mismatch STOP |
| `exact-federation-migration-input.v1` | migration-input HIN/HOUT / `.json` JSON + exact envelope | exact migration input assembler → installer/genesis/oracle/activation/closure | upstream artifact refs+digests (boundary, baseline/oracle, row partition+rows, lineage companion, movement ordinal+rows, key/highwater/idempotency, schema descriptor/registry, archive audit terminal, trust/custody, writepath), target schema descriptor, implementation commit/package, environment, installation/database/incarnation, migration algorithm version; untuk production-shaped full R4 chain wajib juga EM6 evidence manifest/report, EM7 accepted report, dan EM10 retirement evidence sesuai sequencing; fixture/rehearsal subset hanya valid dengan environment/scope label non-production exact | missing/wrong/drifted input STOP; content digest adalah satu-satunya `migrationArtifactSha256` |
| `exact-federation-migration-authorization.v1` | migration-authorization HIN / `.json` JSON + signed exact envelope | owner/owner-delegated signing authority → migration installer/oracle | owner decision XG-22 ref+digest, freeze scope, input digest, implementation/schema digest, environment/installation/incarnation/window/actor/session/device binding, predecessor evidence, expiry, trust/witness refs; no private key/secret | unsigned/expired/wrong environment/wrong input/secret present STOP; bukan operational cutover authorization |
| `exact-federation-migration-report.v1` | migration-report HOUT / `.json` JSON + exact envelope | sealed migration installer → activation/oracle/bridge/closure/owner evidence | input+authorization digests, migration id, state/journal/batch chain, lineage/count/digest reconciliation, schema/trigger inventory, genesis/audit/allocator evidence, crash/recovery evidence, environment | report cannot substitute input; digest/count/state mismatch STOP |
| `exact-federation-first-write-proof.v1` | first-write-proof HOUT / `.json` JSON + exact envelope | first-write rehearsal/proof harness atau runtime activation verifier → bridge/runtime allocator/closure | boundary/ordinal/input/report digests, highwater `N`, first runtime identity, proof `firstOrdinal=N+1`, commit group/ledger/lineage/audit linkage, negative/concurrency test ids, environment | absent/mismatch before operational report-relevant write STOP |
| `exact-federation-activation.v1` | activation-evidence conditional HOUT / `.json` JSON + exact envelope | activation verifier → runtime startup/bridge/closure | migration report pass, first-write proof, writepath registry digest/runtime build, owner/runtime decision refs, bridge consumer version, environment | treating it as owner operational cutover approval/production GO invalid; absent barrier STOP |
| `exact-federation-oracle-report.v1` | oracle-report HOUT / `.json` JSON + exact envelope | independent exact federation verifier → activation/closure/owner evidence | input/authorization/migration report/upstream/writepath/fixture refs, exact DB read-only snapshot binding, per-check pass/fail evidence, implementation package digest, oracle version, environment | oracle using runtime mutation composer as source of truth invalid; fixture PASS cannot promote production |
| `exact-federation-artifact-envelope.v1` | detached exact artifact envelope / `.json` JSON | exact artifact producer → exact artifact consumer/oracle | artifactRole/schema/version/content id/payload digest/canonicalization exact, producer/installation/database refs, signer key epoch, signature algorithm/domain, signature, witness refs | wrapper/container digest substituted for payload digest, wrong domain/signature/key epoch, or payload mutation STOP |

Representation note: merged XG-22 text menyebut logical payload plus detached envelope, tetapi juga mendaftar `payloadBytes` sebagai field envelope. Registry tidak menyelesaikan bentuk wire implementation itu; ia hanya mengunci identity rule bahwa digest authoritative adalah canonical payload digest, bukan wrapper. Bila payload bytes ikut dibawa untuk transport, itu replication/container concern dan tidak boleh mengubah digest atau menjadikan envelope self-authenticating. Bentuk final field wire harus diratifikasi sebagai schema implementation detail sebelum Lane 24/28 implementation.

Authorization note: signature owner pada `exact-federation-migration-authorization.v1` adalah semantic permission evidence. Signature pada generic exact artifact envelope adalah artifact authenticity/custody evidence. Satu tidak menggantikan yang lain; verifier memeriksa keduanya sesuai role.

### 2.6 Signing/trust custody artifacts XG-25

Rows berikut mendaftarkan family yang diperkenalkan `docs/ops/signing-trust-custody-runbook-2026-12.md`. Schema spelling memakai prefix `kasir-sendiri.` persis seperti runbook; jangan dinormalisasi menjadi dot/dash variant lain. Family ini memakai default `kasir-sendiri-canonical-json-sha256-v1`. Remediasi upstream kini mempunyai implementation-exact nested object contract §5.2A/§5.2B; registry tidak menduplikasi seluruh nested schema itu, tetapi validator Lane 28 yang nanti dibuka wajib memperlakukan contract itu sebagai schema detail candidate yang diratifikasi, bukan hanya tabel prose §5.4–§5.7. Signature operational memakai preimage `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash)`, dengan `canonicalPayloadHash` sama dengan root digest artifact, dengan domain exact:

| artifact kind | domain label exact |
|---|---|
| key custody catalog | `kasir-sendiri/signing-trust-custody/key-custody-catalog/v1` |
| key ceremony witness transcript | `kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v1` |
| artifact custody event | `kasir-sendiri/signing-trust-custody/artifact-custody-event/v1` |
| verification report | `kasir-sendiri/signing-trust-custody/verification-report/v1` |

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `kasir-sendiri.signing-key-custody-catalog.v1` | key-custody-catalog external evidence / `.json` JSON | owner/custodian evidence process → trust-bundle adapter/verifier/owner packet/closure | exact closed root/nested object shape §5.2A/§5.2B, environment/installation, catalog sequence+previous digest, epoch ordinal monotonic, public key/fingerprint recompute, exactly-one-active production epoch, valid-from/until transcript digests, previous-epoch digest formula/golden vector, externally captured fingerprint/source class, ownerDecisionRefs/policyRefs/correctionOfCatalogDigest, custody copy entries; no private key/hash private key | chain gap/rollback/fork, fingerprint reuse, wrong source class, zero/multiple active operational pass, secret present STOP |
| `kasir-sendiri.signing-key-ceremony-transcript.v1` | key-ceremony-transcript witness evidence / `.json` JSON | ceremony operator/witness/custodian → catalog/custody ledger/verifier/owner packet | exact closed root/nested object shape §5.2A/§5.2B, transcript sequence+previous digest, ceremony kind exact, ownerDecisionRefs, participant/subject/procedure/execution context, ordered steps, artifact refs, deviations, secret scan, controlled witness mode/attestation artifact/owner deviation binding, transcriptDigest | bare label as production witness, unapproved deviation, missing chain/digest, secret leak STOP |
| `kasir-sendiri.artifact-custody-event.v1` | artifact-custody-event ledger / `.jsonl` JSONL | custodian/operator artifact process → verification report/trust validation/owner packet/closure | exact closed root/nested object shape §5.2A/§5.2B, ledger id, sequence+previous event digest, artifact object content id/digest/environment/incarnation required-nullable, closed action enum `create/verify/relocate/backup/restore-verify/approve-destruction/destroy/quarantine`, action endpoint matrix `fromCustody`/`toCustody`, verification object, native evidence refs, witness/owner refs; JSONL newline framing excluded from event digest | sequence gap/fork, content mismatch, missing critical witness/policy ref, malformed JSONL/canonical line STOP |
| `kasir-sendiri.signing-trust-verification-report.v1` | signing-trust-verification-report HOUT / `.json` JSON | independent trust/custody verifier → owner packet/trust-bundle validation/closure | exact closed root/nested object shape §5.2A/§5.2B, subject artifact digest/binding, trusted fingerprint source class+capture/catalog digests, trust bundle digest when applicable, verifier identity/version/independence, closed checkId registry canonical order, exact `XG25_*` failure codes/`failureReasons[]` aggregation, negative drill refs, outcome exact `pass/fail-closed/quarantined` | `pass-with-gaps` invalid; `artifact-root`/`database-under-verify` trusted source pass invalid; checks missing/outcome inconsistency STOP |

Digest override note untuk family XG-25: runbook mendefinisikan `catalogDigest`, `transcriptDigest`, `eventDigest`, dan `reportDigest` sebagai field embedded, tetapi input root digest explicitly menghilangkan root digest property itu dan root `signature` tanpa stripping recursive pada nested refs. Karena itu pola ini tidak melanggar larangan circular self-embedding registry: digest tetap dihitung atas unsigned canonical object, bukan bytes yang memuat digest itu sendiri. JSONL newline pada custody event hanya framing transport dan tidak ikut event digest. Jangan mencampur dua digest level: root object digest untuk empat evidence JSON memakai canonical object bytes; `digestRef`/`evidenceRef` Lane 25 memakai canonical bytes bila targetnya object JSON operational, tetapi final file bytes bila targetnya file/artifact non-JSON atau native artifact dengan internal streaming/content-id contract berbeda. Native internal artifact digest tidak menggantikan reference digest eksternal Lane 25.

Custody artifacts adalah operational evidence inputs/companions. Mereka tidak menggantikan `archive-cutoff-trust-bundle.v1`, native `em6-relocation-event/v1`, backup verification evidence, copy governance forms, atau artifact bytes/content digest sebagai authority. Mereka mereferensikan native evidence by digest; mismatch content tidak pernah dapat “disahkan” oleh custody event. Private-key copy bukan content-bearing artifact dan tidak boleh direpresentasikan sebagai `artifact-custody-event.v1` atau dimasukkan ke `artifacts[]` transcript; canonical representation v1 hanya transcript `subject.kind:"signing-key"` plus `custodyCopies[]` catalog, tanpa private-key bytes/hash dan tanpa fingerprint-as-content-digest.

### 2.7 WS-04 production-copy rehearsal artifacts

Rows berikut hanya mendaftarkan artifact WS-04 yang mempunyai schema/version exact pada integrated design. Mereka adalah rehearsal evidence, bukan production evidence. Semantic phase/gate/custody WS-04 tetap milik `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`; registry tidak mengubah owner thresholds, XG-27/XG-28, atau production migration GO. Artifact roles WS-04 lain yang belum mempunyai schema exact tetap deferred di section 2.8.

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `ws04-rehearsal-run-manifest.v1` | rehearsal-run-manifest HOUT / `.json` JSON | WS-04 harness/operator → owner packet, XG-27/XG-28 evidence reviewer, closure support | run/rehearsal/candidate/copy identity, migration mode, copy topology, source backup/content scope/restore evidence, phase entries, artifact inventory content ids/digests/byte counts/schema versions/producers/custody/redaction/retention/environment/dataClass/artifactPurpose, measurement/failure/deviation/oracle/custody refs, witness/actor refs | wrong environment/dataClass, missing zero-row/deviation refs, artifact digest/custody mismatch, rehearsal-as-production substitution STOP |
| `ws04-rehearsal-deviation-log.v1` | rehearsal-deviation-log mandatory HOUT / `.json` JSON object berisi `rows[]` | WS-04 harness/operator → run manifest/owner packet/XG-27 evidence reviewer | run/candidate/migration mode/phase binding, contractRef, deviation class, redacted description, actor/witness/timestamps, affected artifact/measurement refs, impact, owner disposition refs; explicit zero-row artifact plus empty-set digest when no deviations | absent log never means zero deviations; owner-pending row without written disposition, invalidating accepted deviation, raw production rows, or failure disguised as deviation STOP |
| `ws04-report-oracle-reconciliation.v1` | rehearsal-report-oracle-reconciliation HOUT / `.json` JSON | independent WS-04 oracle harness → run manifest/owner packet/bridge readiness assessment | frozen query matrix refs/digests, oracle artifact refs, router artifact refs, comparison results, exact mismatch/provenance counts/digests, snapshot/phase/environment/dataClass binding, performance measurements | non-independent oracle, changed query matrix without amendment, sampling substitution, numeric/provenance/error mismatch, mixed epoch, partial export STOP |

WS-04 rows tidak menjadi production evidence karena signed atau schema-valid. `environment`/`dataClass`/`artifactPurpose` adalah critical binding; promoting controlled rehearsal evidence into production seal, activation, operational cutover, XG `production-verified`, atau migration input semantic authority harus fail-closed.

### 2.8 Integrated-scope boundary dan deferred correction surface

1. `xg25-signing-trust-custody-packet` adalah logical packet composition, bukan satu artifact schema/file monolitik. Ia tidak mempunyai `artifactContentId` tunggal dalam registry v1; packet validity dievaluasi dari catalog/transcript/custody-event/verification-report/native-evidence refs dan digest chain masing-masing.
2. Negative drill report belum mempunyai independent artifact schema pada runbook terintegrasi. Ia hanya registered sebagai reference/evidence input pada verification report sampai Lane 25 atau amendment owner menghasilkan schema versioned. Jangan menganggap prose drill ad hoc machine-valid.
3. Owner packet machine artifact, artifact CAS copy/restore/verification/relocation/retention/destruction artifact schemas, EM7+ proposal formats, dan WS-04 artifact roles tanpa schema exact **out of scope normalization registry v1** walaupun dokumen upstream mereka sudah terintegrasi/atau dikoreksi pada `integrate/keeper` yang diinspeksi. Alasannya bukan lagi ketiadaan dokumen, melainkan status owner-ratification/correction/supplemental-gate yang belum final dan belum adanya schema artifact machine-complete untuk family tersebut. Rows WS-01/WS-04 yang didaftarkan di atas hanya coordination candidate; rows bridge/projection/scale lama tetap candidate contract dan tidak boleh dibaca sebagai final CAS/EM7+/WS-04 schema. Menambah/mengubah family itu memerlukan refreshed registry amendment setelah owner-ratified/correction-scoped schema ada.
4. Partition executable spec menyatakan `tableBindings[]` pada selection matrix sebagai dependency additive/amendment dan generated full registry entries belum machine-complete. Registry v1 tidak menganggap shape final `tableBindings[]` settled; implementation matrix wajib fail/STOP sampai schema itu diratifikasi/versioned.
5. Exact federation family didaftarkan sebagai coordination candidate. Ia tidak membatalkan hard gates XG-22, XG-19, schema allocation, writepath refactor, production artifact availability, WS-04 rehearsal, owner authorization, atau operational cutover gates.
6. `exact-genesis-binding.v1` dari draft R4 awal **de-registered/superseded sebelum ratifikasi** oleh `exact-federation-migration-input.v1` sebagai `migrationArtifactSha256`. Ia tidak terdaftar sebagai artifact production, tidak boleh menjadi root paralel, dan consumer yang menemukannya pada artifact baru harus fail-closed sebagai unknown/unsupported schema kecuali owner-approved compatibility translation eksplisit ada.
7. `exact-federation-first-write-proof.v1` mempunyai lifecycle ambiguity pada integrated XG-22: activation barrier menyebut first-write rehearsal/proof fixture sebelum production activation, sedangkan field proof menjelaskan first runtime movement/write. Registry tidak menyelesaikan apakah satu schema cukup dengan phase+environment binding atau harus dipisah menjadi rehearsal-proof dan production-first-write-proof roles/versions. Yang dikunci v1: fixture/rehearsal proof tidak pernah memenuhi production first-write/closure evidence, dan production evidence harus terikat actual production incarnation/input/report/activation chain.
8. WS-04 rehearsal evidence adalah gate/decision-support evidence, bukan semantic lineage input. Registry v1 tidak menambahkan WS-04 run/oracle refs ke `migrationArtifactSha256` minimum; apakah owner authorization atau XG closure evidence wajib hash-bind refs itu tetap pertanyaan ratification terpisah. Jangan mempromosikan rehearsal artifact menjadi production artifact hanya karena schema valid.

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

Golden vector positive/negative wajib dibuat saat implementation lane dibuka, meliputi: schema valid, `.jsonl` suffix pada `artifactSchema` reject, `baseline-artifact.v1` alias reject, wrong role, wrong environment, fixture-as-production reject, missing snapshot binding, optional digest absent-vs-null confusion, compressed bytes mistaken for logical payload digest, basename collision, type confusion partition/reportRoute, ordinal manifest gap, complement substitution, evidence-state illegal promotion, exact artifact canonicalization-domain confusion (boundary vs report-federation), WS-01 owner-correction canonical-byte/noncanonical/ordering/hash/unused-correction negatives, WS-04 rehearsal-as-production promotion, absent deviation log falsely interpreted as zero deviations, invalidating deviation falsely accepted as valid evidence, WS-04 locatorHint substitution for content identity, registry currency/staleness trigger ignored, wrong exact signature domain, migration input/report substitution, authorization containing secret, custody catalog sequence/fingerprint rollback, custody event JSONL newline/digest framing error, witness transcript bare-label substitution, verification report `pass-with-gaps` invalid outcome, dan trusted fingerprint sourced from artifact-root/database-under-verify.
