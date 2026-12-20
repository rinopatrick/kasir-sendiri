# XG-03 evidence pack — WS-01 streaming/count/hash/accessor contract

Tanggal: 2026-12-20. Status: evidence untuk independent technical verdict + owner decision XG-03.

## 1. Contract names implemented (kontrak r1 section 3 exact)

`src/db/exact-money-movement-cost-corrections.ts` mengekspor persis:

- Constants: `MOVEMENT_COST_OWNER_CORRECTIONS_ARTIFACT_KIND`, `MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION`,
  `MOVEMENT_COST_OWNER_CORRECTIONS_MAX_ARTIFACT_BYTES` (1048576), `MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE` (512),
  `MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS` (1024)
- `ExactMoneyMovementCostOwnerCorrectionValidationFailureCode` — 33 failure codes exact sesuai kontrak
- `ExactMoneyMovementCostOwnerCorrectionValidationError` dengan `code`, optional `correctionSequence`/`movementId`
- `ExactMoneyMovementCostOwnerCorrection` value object (evidenceHash = artifact content hash)
- Sink/accessor/workspace interfaces: `ExactMoneyMovementCostOwnerCorrectionIngestionSink`,
  `ExactMoneyMovementCostOwnerCorrectionAccessor`, `ExactMoneyMovementCostOwnerCorrectionWorkspacePort`,
  session/position/batch/summary/failure types, `ExactMoneyMovementCostOwnerCorrectionLookupContract`
- Entry points: `surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input)` (pass 1, tanpa workspace/db),
  `validateExactMoneyMovementCostOwnerCorrections(db, input)` (pass 2: byte-identical proof + semantic + ingestion)
- Fixture helper: `createMovementCostOwnerCorrectionsFixtureWorkspace()` — Map total HANYA fixture dengan
  budget keras 1024 rows (`fixture_map_budget_exceeded`); production workspace SQLite adalah territory WS-02

## 2. Bukti tidak ada ReadonlyMap total di production path

- Duplicate detection: adjacent previous-movementId pada array wajib-sorted (kontrak 4.3) — implementasi
  `validateEnvelopeAndShape` hanya menyimpan `previousMovementId` string tunggal, tidak ada Set/Map.
- Ingestion streaming batch maksimum 512 via `sink.writeBatch()`; validator tidak membungkus sink dalam
  outer transaction (sink = transaction owner); resume semantics 4.4: sequence committed dilewati untuk
  insert/semantic tetapi tetap divalidasi shape/order/chain.
- `ValidatedExactMoneyExecutionArtifacts.movementCostOwnerCorrections` mengekspos `accessor` (indexed
  point lookup) + `lookupContract.totalMaterialization='forbidden'` — konsumen production tidak menerima Map.
- `ownerSplitCorrections` tetap ReadonlyMap — itu kontrak EM7 sale-split existing, explicitly out of scope
  amendment (kontrak 3.5 paragraph terakhir).

## 3. Canonical byte rules v1 (section 2.3)

Custom recursive parser membuktikan: UTF-8 no BOM, tidak ada trailing byte/newline, tidak ada whitespace
insignificant, object keys sorted UTF-16 order, duplicate key terdeteksi saat parse, unknown fields forbidden
di root/executionWindow/body/correction, number shortest-round-trip, string escaping exact — byte input wajib
persis canonical re-emission (`canonicalEmit(value) === text`).

## 4. Validation protocol (section 4.1/4.2)

- Survey pass: byte cap 1 MiB, sha256 reference equality, parse+shape+order+count+chainHash — tanpa db lookup.
- Validation pass: re-parse byte-identical (`artifact_hash_mismatch`/`ingestion_count_mismatch`/`ingestion_chain_mismatch`),
  envelope binding installation/schema/app/backup/window/createdAt ordering (drill freshness, not-future).
- Semantic per-row indexed dengan bigint read mode: existence → item match → exact-presence guard terminal
  `movement_already_exact` (menang walaupun legacy dirty/conflict) → shared precedence 4.2 via
  `classifyMovementRowEvidence` dari `src/db/movement-cost-repair-classification.ts` (SEMANTICS BERSAMA dengan
  scan tooling — tidak ada drift) → inheritance reversal + pairing transfer via indexed point lookups
  (dirty-dirty pair wajib equal-cost correction dalam artifact yang sama) → `approvedBy` active owner.
- Dirty row tanpa correction bukan failure artifact — tetap ordinary conversion rejected (posture fail-closed EM6).

## 5. Golden proof / tests

`tests/movement-cost-corrections-validator.test.ts` — 13/13 hijau:
golden artifact end-to-end (survey + ingestion + accessor roundtrip), trailing newline, unsorted keys,
duplicate key, unknown field, hash mismatch, empty corrections, noncanonical movementId, order/duplicate
termasuk int64 numeric ordering ('9' < '10' benar secara numerik), semantic matrix (not-found, item-mismatch,
already-exact pada physical exact dirty-legacy, convertible, manual-input purchase), non-owner approvedBy,
binding mismatch, batching 600 rows dalam batch ≤512.

`tests/movement-cost-repair.test.ts` — 15/15 hijau (tidak berubah; classification extraction bersama aman).

## 6. Integration 3.5

`validateExactMoneyExecutionArtifacts` diperluas optional tanpa mengubah sale-split legacy path: artifact
`movementCostOwnerCorrections` + survey + workspace; hash masuk key exact `movement_cost_owner_corrections`
di artifactHashes → mempengaruhi preconditionEvidenceHash sesuai kontrak 2.4; survey/workspace tanpa artifact
= programmer error.

## 7. Verify

`verify-ws01-validator.log` — typecheck + static guard + full test suite. Lihat RC di dalamnya.
