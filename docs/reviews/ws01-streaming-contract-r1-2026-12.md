# Kontrak implementasi WS-01 streaming/count/hash/accessor untuk owner correction movement cost (r1)

Tanggal: 2026-12-15
Status: **draft kontrak r1 remediated untuk ratifikasi owner; bukan keputusan owner gate, bukan klaim implementation-ready, dan bukan production GO. Remediasi post-merge ini menutup defect review B1-B4; ia tidak menutup ADV-12 dan tidak membuka freeze implementation.**
Scope: amendment implementasi terhadap `docs/ops/ws01-scale-cost-fix-design-2026-12.md` untuk artifact `movement_cost_owner_corrections`
Authority pembacaan: `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`, khususnya XG-03/C-11, bersama `docs/ops/em6-streaming-redesign-2026-12.md` amendemen r3, terutama R3-08 dan R3-15

Dokumen ini menutup gap yang tersisa di desain WS-01: bagaimana artifact owner-correction movement cost divalidasi, di-ingest, dihitung, di-hash, dan diakses tanpa materialisasi production-scale `ReadonlyMap`. Dokumen ini adalah **kontrak implementation-facing**: nama TypeScript/SQL di bawah adalah nama yang wajib dipakai implementasi kecuali owner meratifikasi amendment baru. Keberadaan dokumen ini sendiri **tidak** membuka freeze implementation dan tidak membuat WS-02 boleh mulai.

## 0. Keputusan yang ditutup

### 0.1 Resolusi ambiguitas 1 MiB versus larangan `ReadonlyMap`

1. `MAX_ARTIFACT_BYTES = 1024 * 1024` tetap **input byte budget** untuk artifact evidence. Budget ini membatasi ukuran file mentah yang dapat diterima.
2. Budget 1 MiB **bukan** izin untuk mengubah seluruh isi semantic artifact menjadi `ReadonlyMap`, array total, object index total, atau struktur live lain yang sebanding dengan jumlah correction `N` pada path production.
3. Alasan arsitekturalnya bukan hanya byte input. Object/array/map entry JavaScript memiliki overhead semantic dan pointer per entry yang dapat jauh lebih besar daripada byte JSON mentah; karena itu R3-08 memperlakukan owner correction sebagai domain `O(N)` walaupun file v1 kebetulan dibatasi 1 MiB.
4. Path production wajib streaming one-correction-at-a-time saat parsing, batch write ke workspace, dan lookup ber-index saat scan. Heap untuk semantic correction live dibatasi oleh batch constant, bukan oleh `N`.
5. Compatibility helper yang materializing map hanya boleh untuk fixture/test kecil dan hard-capped; lihat section 8. Helper itu bukan bagian dari runtime production contract.
6. Perubahan byte cap pada masa depan tidak otomatis mengubah larangan materialisasi. Perubahan cap, wire schema, validation rules, atau memory posture memerlukan version/owner decision baru.

### 0.2 Keputusan format v1

- Artifact kind tetap `movement_cost_owner_corrections`.
- `formatVersion` v1 adalah `1`.
- `validationRulesVersion` v1 adalah string exact `movement-cost-owner-corrections-validation/v1`.
- Byte file v1 wajib canonical; canonicalization algorithm contract diberi label dokumentatif `movement-cost-owner-corrections-artifact-json/v1`.
- Array `body.corrections` wajib diurutkan ascending secara numerik berdasarkan `movementId`.
- Artifact kosong (`corrections` hilang, bukan array, atau array kosong) invalid. Jika tidak ada row yang perlu dikoreksi, artifact tidak boleh dilampirkan.
- Hash artifact yang masuk binding adalah sha256 atas **byte file mentah**. Karena byte wajib canonical, hash ini sekaligus adalah hash content canonical untuk v1.
- Unknown `formatVersion`, `validationRulesVersion`, `artifactKind`, unknown root/body/correction fields, atau noncanonical bytes fail closed.

## 1. Batas kepemilikan implementasi

Kontrak ini memisahkan ownership agar WS-01 dan WS-02 tidak saling menebak:

1. **WS-01 implementation** memiliki artifact schema, streaming validator, validation failure semantics, kompatibilitas fixture helper, golden vectors artifact, dan integrasi semantic evidence report.
2. **WS-02/EM6 streaming implementation** memiliki SQLite workspace concrete implementation, sink transactional batching, accessor implementation, scan integration, checkpoint/resume integration, dan scale harness.
3. Interface di dokumen ini adalah shared contract. WS-01 tidak boleh meng-hardcode assumption bahwa sink adalah SQLite workspace konkret; WS-02 tidak boleh mengubah shape artifact/validator output secara lokal.
4. Implementasi akhir dapat menempatkan kode di file yang sama untuk alasan dependency, tetapi exported names dan semantic contract di section 3-6 tetap exact.

## 2. Artifact wire contract v1

### 2.1 Shape root exact

Artifact adalah satu JSON object dengan unknown fields dilarang:

```ts
interface MovementCostOwnerCorrectionsArtifactJsonV1 {
  readonly formatVersion: 1;
  readonly artifactKind: 'movement_cost_owner_corrections';
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: {
    readonly id: string;
    readonly startedAt: string;
    readonly endsAt: string;
  };
  readonly createdAt: string;
  readonly validationRulesVersion: 'movement-cost-owner-corrections-validation/v1';
  readonly body: {
    readonly decidedAt: string;
    readonly ownerDecisionRef: string;
    readonly corrections: readonly MovementCostOwnerCorrectionJsonV1[];
  };
}

interface MovementCostOwnerCorrectionJsonV1 {
  readonly movementId: string;
  readonly itemId: string;
  readonly unitCostMinor: string;
  readonly reconstructionMethod: 'moving_average_replay';
  readonly reconstructionEvidenceHash: string;
  readonly reason: string;
  readonly approvedBy: string;
}
```

Interface di atas adalah deskripsi wire JSON. Nama interface TypeScript runtime tidak wajib diekspor; nama exported runtime yang wajib ada didaftarkan di section 3.

### 2.2 Field dan domain scalar

- Semua string non-empty wajib non-empty setelah Unicode trim. `ownerDecisionRef`, `installationId`, `appVersion`, `backupId`, `executionWindow.id`, `reason`, dan `approvedBy` tidak boleh kosong.
- `movementId` dan `itemId` adalah canonical positive integer string: hanya digit ASCII, tanpa leading zero, nilai minimum `1`, nilai maksimum `9223372036854775807`.
- `unitCostMinor` adalah canonical non-negative integer string: hanya digit ASCII, tanpa leading zero kecuali nilai persis `0`, nilai maksimum `9223372036854775807`.
- `reconstructionEvidenceHash` adalah lowercase hex sha256 tepat 64 karakter.
- `formatVersion` dan `schemaVersion` adalah JSON integer finite. Untuk flow EM-6 production normal, `schemaVersion` adalah schema sumber migration (baseline pinned saat ini `25`), bukan schema target `901`.
- `createdAt`, `decidedAt`, `executionWindow.startedAt`, dan `executionWindow.endsAt` adalah ISO-8601 UTC/RFC3339 timestamps yang dapat diparse; ordering/binding rules mengikuti artifact execution existing di `validateExactMoneyExecutionArtifacts`.
- Tidak ada per-field byte/character cap tambahan. Total cap artifact 1 MiB adalah satu-satunya budget wire v1; security posture fail-closed tetap berlaku bila byte cap terlampaui.

### 2.3 Canonical byte rules `movement-cost-owner-corrections-artifact-json/v1`

Untuk v1, byte file wajib persis output canonical emission dari object hasil parse dengan aturan berikut:

1. Encoding UTF-8 tanpa BOM.
2. Tidak ada trailing newline atau byte tambahan setelah JSON text.
3. Object keys disortir dengan ordering UTF-16 code unit yang sama seperti canonical small-object EM6.
4. Tidak ada whitespace insignificant.
5. Array mempertahankan ordering input; untuk artifact ini ordering `body.corrections` wajib numeric ascending oleh `movementId`.
6. Number menggunakan shortest-round-trip representation `JSON.stringify`; integer tidak boleh dieja sebagai floating/exponential bila canonical emission tidak demikian.
7. String menggunakan escaping exact `JSON.stringify` JavaScript.
8. Duplicate object keys dalam JSON text invalid.
9. Unknown fields pada root, `executionWindow`, `body`, atau correction row invalid.

Catatan batas: label `movement-cost-owner-corrections-artifact-json/v1` adalah label artifact WS-01, bukan root binding object `em6-canonical-json-small/v1`. Aturan byte-nya sengaja kompatibel untuk plain JSON agar implementasi dapat menggunakan satu canonicalizer yang sama, tetapi artifact tidak menambahkan field `algorithm` baru ke envelope.

### 2.4 Hash yang berlaku

- `artifactContentHash`: lowercase hex sha256 atas byte file mentah.
- Karena byte wajib canonical, `artifactContentHash` juga mengikat semantic content v1. Tidak ada hash content kedua yang berbeda untuk v1.
- `ExactMoneyArtifactReference.sha256` untuk artifact ini wajib sama persis dengan `artifactContentHash`; mismatch fail closed.
- `reconstructionEvidenceHash` berbeda dari `artifactContentHash`: yang pertama adalah hash proof replay per movement, yang kedua adalah hash artifact evidence keseluruhan.
- Hash artifact masuk sebagai key exact `movement_cost_owner_corrections` di `artifactHashes`, sehingga mempengaruhi `preconditionEvidenceHash`, `em6_data_binding_hash`, dan evidence binding EM6 sesuai R3.

## 3. Runtime API contract exact

Nama-nama ini adalah contract names yang harus diekspor implementasi. Pada HEAD saat ini nama-nama baru ini belum ada; dokumen ini tidak mengklaim sebaliknya.

### 3.1 Constants dan failure codes

Di `src/db/exact-money-precondition-artifacts.ts`:

```ts
export const MOVEMENT_COST_OWNER_CORRECTIONS_ARTIFACT_KIND = 'movement_cost_owner_corrections' as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION = 'movement-cost-owner-corrections-validation/v1' as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_MAX_ARTIFACT_BYTES = 1024 * 1024 as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE = 512 as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS = 1024 as const;

export type ExactMoneyMovementCostOwnerCorrectionValidationFailureCode =
  | 'artifact_reference_missing'
  | 'artifact_unreadable'
  | 'artifact_too_large'
  | 'artifact_hash_mismatch'
  | 'artifact_malformed_json'
  | 'artifact_not_canonical_json'
  | 'artifact_duplicate_key'
  | 'artifact_unknown_field'
  | 'artifact_kind_mismatch'
  | 'artifact_unknown_format_version'
  | 'validation_rules_version_mismatch'
  | 'artifact_binding_mismatch'
  | 'corrections_missing_or_empty'
  | 'correction_shape_invalid'
  | 'correction_order_invalid'
  | 'correction_duplicate_movement_id'
  | 'movement_id_noncanonical'
  | 'item_id_noncanonical'
  | 'unit_cost_minor_noncanonical'
  | 'reconstruction_method_unsupported'
  | 'reconstruction_hash_invalid'
  | 'approved_by_not_active_owner'
  | 'movement_not_found'
  | 'movement_item_mismatch'
  | 'movement_already_exact'
  | 'movement_not_cost_repair_candidate'
  | 'ingestion_workspace_missing'
  | 'ingestion_state_conflict'
  | 'ingestion_checkpoint_mismatch'
  | 'ingestion_count_mismatch'
  | 'ingestion_chain_mismatch'
  | 'fixture_map_budget_exceeded'
  | 'correction_unused';

export class ExactMoneyMovementCostOwnerCorrectionValidationError extends Error {
  readonly code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode;
  readonly correctionSequence?: number;
  readonly movementId?: string;
  constructor(
    code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode,
    message: string,
    options?: {
      readonly correctionSequence?: number;
      readonly movementId?: string;
      readonly cause?: unknown;
    },
  );
}
```

`correction_unused` tidak dilempar oleh parser awal karena pemakaian hanya diketahui setelah scan; ia dilempar oleh `assertAllUsed()` pada accessor. Ia juga bukan public runtime failure mentah: EM6 wajib menangkapnya dan mengubahnya menjadi shaped error `owner_correction_use_accounting_failed` sesuai amendemen additive di `docs/ops/em6-streaming-redesign-2026-12.md`. Semua failure lain yang terdeteksi saat validation/ingestion dilempar sebagai `ExactMoneyMovementCostOwnerCorrectionValidationError`.

### 3.2 Correction value object

```ts
export interface ExactMoneyMovementCostOwnerCorrection {
  readonly movementId: string;
  readonly itemId: string;
  readonly unitCostMinor: string;
  readonly reconstructionMethod: 'moving_average_replay';
  readonly reconstructionEvidenceHash: string;
  readonly reason: string;
  readonly approvedBy: string;
  readonly evidenceHash: string;
}
```

`evidenceHash` diisi validator dan wajib sama dengan `artifactContentHash`. Inilah nilai yang menjadi `ownerCorrectionEvidenceHash` pada row evidence EM6. `reconstructionEvidenceHash` tetap field proof per-row dan tidak diganti oleh artifact hash.

**Int64 typed binding exact.** `movementId`, `itemId`, dan `unitCostMinor` adalah canonical decimal string pada wire/API object. Sebelum SQLite insert/lookup, validator/accessor mengonversi sekali dengan `BigInt(decimalString)` setelah validasi canonical/range dan mengikat parameter sebagai bigint typed value. Query SQLite yang membaca `movement_id`, `item_id`, `unit_cost_minor`, `qty_scaled`, atau `reversal_of` wajib memakai bigint read mode/accessor typed equivalent. Dilarang memakai `Number(...)`, unary plus, `parseInt`, atau floating arithmetic di seluruh movementId/itemId/unitCostMinor/qty int64 path. `correctionSequence`, batch sequence, dan count boleh `number` karena dibatasi oleh artifact byte cap, tetapi binding SQL tetap memakai integer exact. Comparator ordering decimal-string canonical dapat memakai `(length, lexicographic)` atau `BigInt`; keduanya harus equivalent untuk string canonical tanpa leading zero.

### 3.3 Workspace port, sink, batch, accessor

```ts
export interface ExactMoneyMovementCostOwnerCorrectionLookupContract {
  readonly primaryKey: 'movement_id';
  readonly uniqueIndex: 'owner_corrections_movement_idx';
  readonly ordering: 'correction_sequence';
  readonly accessPattern: 'indexed_point_lookup_or_bounded_batch';
  readonly totalMaterialization: 'forbidden';
}

export type ExactMoneyMovementCostOwnerCorrectionIngestionState =
  | 'not_started'
  | 'ingesting'
  | 'validated'
  | 'validation_failed'
  | 'failed';

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSession {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionPosition {
  readonly state: ExactMoneyMovementCostOwnerCorrectionIngestionState;
  readonly correctionsIngested: number;
  readonly lastCommittedCorrectionSequence: number | null;
  readonly correctionChainHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionBatch {
  readonly ingestionBatchSequence: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly corrections: readonly ExactMoneyMovementCostOwnerCorrection[];
  readonly correctionsIngested: number;
  readonly correctionChainHash: string;
  readonly checkpointHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSummary {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly correctionCount: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionFailure {
  readonly failureClass: 'validation' | 'operational';
  readonly code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode;
  readonly message: string;
  readonly correctionSequence?: number;
  readonly movementId?: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSink {
  prepareIngestion(session: ExactMoneyMovementCostOwnerCorrectionIngestionSession): ExactMoneyMovementCostOwnerCorrectionIngestionPosition;
  writeBatch(batch: ExactMoneyMovementCostOwnerCorrectionIngestionBatch): void;
  completeIngestion(summary: ExactMoneyMovementCostOwnerCorrectionIngestionSummary): void;
  failIngestion(failure: ExactMoneyMovementCostOwnerCorrectionIngestionFailure): void;
}

export interface ExactMoneyMovementCostOwnerCorrectionAccessor {
  getByMovementId(movementId: string): ExactMoneyMovementCostOwnerCorrection | null;
  markUsed(movementId: string, scanBatchSequence: number): void;
  count(): number;
  countUnused(): number;
  assertAllUsed(): void;
}

export interface ExactMoneyMovementCostOwnerCorrectionWorkspacePort {
  readonly ingestion: ExactMoneyMovementCostOwnerCorrectionIngestionSink;
  readonly accessor: ExactMoneyMovementCostOwnerCorrectionAccessor;
  readonly lookupContract: ExactMoneyMovementCostOwnerCorrectionLookupContract;
}
```

Ketentuan exact:

- `corrections.length` dalam satu batch maksimum `MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE` (`512`).
- `firstCorrectionSequence`, `lastCorrectionSequence`, `ingestionBatchSequence`, dan `correctionsIngested` memakai zero-based monotonic integers tanpa gap.
- Kepemilikan transaction ingestion dinyatakan exact di section 5. Validator tidak boleh membungkus `prepareIngestion`/`writeBatch`/`completeIngestion`/`failIngestion` dalam outer transaction; sink implementation adalah transaction owner untuk setiap ingestion method.
- `markUsed()` adalah update workspace low-level dan wajib dipanggil dalam transaction batch scan yang sama dengan evidence rows/checkpoint scan. Ia tidak boleh memulai transaction tersendiri; scan batch owner adalah EM6 scan checkpoint writer.
- `assertAllUsed()` melakukan aggregate SQL/count, bukan materialisasi semua correction. Bila ada yang belum dipakai, ia melempar `ExactMoneyMovementCostOwnerCorrectionValidationError` dengan code `correction_unused` dan diagnostic count yang bounded.
- `getByMovementId()` hanya menerima canonical positive integer string. Pelanggaran caller contract adalah programmer error, bukan artifact validation failure.

### 3.4 Survey dan validator entrypoint

WS-02 menurunkan workspace key dari `em6_data_binding_hash`, sedangkan inventory memerlukan correction count. Untuk menghindari circular dependency, kontrak memakai dua pass streaming yang keduanya bounded-memory: survey tanpa workspace untuk membuktikan byte/hash/shape/count/chain, lalu validation+ingestion ke workspace yang sudah di-key oleh binding. Survey tidak melakukan semantic database validation; validation+ingestion mengulang parse dan membuktikan hasilnya byte-identical dengan survey sebelum memakai count itu.

```ts
export interface ExactMoneyMovementCostOwnerCorrectionsSurveyInput {
  readonly reference: ExactMoneyArtifactReference;
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly drillVerifiedAt: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionsSurveyResult {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly correctionCount: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1';
}

export function surveyExactMoneyMovementCostOwnerCorrectionsArtifact(
  input: ExactMoneyMovementCostOwnerCorrectionsSurveyInput,
): ExactMoneyMovementCostOwnerCorrectionsSurveyResult;

export interface ExactMoneyMovementCostOwnerCorrectionsValidationInput
  extends ExactMoneyMovementCostOwnerCorrectionsSurveyInput {
  readonly survey: ExactMoneyMovementCostOwnerCorrectionsSurveyResult;
  readonly workspace: ExactMoneyMovementCostOwnerCorrectionWorkspacePort;
}

export interface ExactMoneyMovementCostOwnerCorrectionsValidationResult {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly correctionCount: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1';
  readonly ingestionComplete: true;
  readonly lookupContract: ExactMoneyMovementCostOwnerCorrectionLookupContract;
  readonly accessor: ExactMoneyMovementCostOwnerCorrectionAccessor;
}

export function validateExactMoneyMovementCostOwnerCorrections(
  db: DatabaseSync,
  input: ExactMoneyMovementCostOwnerCorrectionsValidationInput,
): ExactMoneyMovementCostOwnerCorrectionsValidationResult;
```

Nama `drillVerifiedAt` sengaja sama dengan field existing pada input `validateExactMoneyExecutionArtifacts`; jangan membuat alias kedua seperti `restoreDrillVerifiedAt`. Timestamp validation memakai clock proses yang sama dengan artifact validator existing; test deterministic mengendalikan clock melalui test harness, bukan menambah parameter runtime opsional.

Karena artifact v1 menolak `corrections` kosong, `firstCorrectionSequence` selalu `0` dan `lastCorrectionSequence` selalu `correctionCount - 1` pada survey/validation result yang berhasil. Tidak ada encoding null untuk success result.

### 3.5 Integrasi `validateExactMoneyExecutionArtifacts`

`validateExactMoneyExecutionArtifacts` diperluas tanpa mengubah sale-split legacy path:

```ts
export interface ValidatedExactMoneyExecutionArtifacts {
  readonly preconditionEvidenceHash: string;
  readonly ownerSplitCorrections: ReadonlyMap<string, ExactMoneyOwnerSplitCorrection>;
  readonly movementCostOwnerCorrections?: ExactMoneyMovementCostOwnerCorrectionsValidationResult;
}
```

Input artifacts core juga memperoleh optional `movementCostOwnerCorrections?: ExactMoneyArtifactReference`, dan input validator top-level memperoleh optional `movementCostOwnerCorrectionsSurvey?: ExactMoneyMovementCostOwnerCorrectionsSurveyResult` plus `movementCostOwnerCorrectionWorkspace?: ExactMoneyMovementCostOwnerCorrectionWorkspacePort`. Bila artifact movement-cost ada, survey dan workspace port wajib diberikan oleh caller; survey yang sama harus menjadi sumber count inventory/data binding. Bila survey/workspace diberikan tanpa artifact movement-cost, itu programmer error wiring. Result tidak mengekspos `ReadonlyMap` movement-cost; konsumen production memakai `movementCostOwnerCorrections.accessor`.

`ownerSplitCorrections` tetap `ReadonlyMap` karena itu kontrak EM7 sale-split existing dan berada di luar scope amendment ini. Keberadaannya tidak menjadi preseden izin untuk movement-cost production-scale map.

## 4. Validation protocol exact

### 4.1 Pass dan ordering

Validator mengikuti ordering deterministic berikut:

1. **Survey reference/byte pass:** stat file, enforce byte cap, baca byte untuk hashing/canonical proof, hitung `artifactContentHash`, bandingkan dengan `reference.sha256`.
2. **Survey parse/stream pass:** parse JSON secara incremental atau tokenizer streaming; production path tidak boleh `JSON.parse` object total. Duplicate key, noncanonical byte, envelope/binding, shape/scalar/order corrections, count, dan `correctionChainHash` divalidasi/dihitung. Survey tidak melakukan semantic lookup database dan tidak menyimpan semantic collection total.
3. **Binding/workspace bootstrap:** orchestration EM6 memakai survey result untuk mengisi `movementCostOwnerCorrections` inventory, menghitung input inventory/data binding, lalu membuka/membuat workspace ber-key binding itu. Ini adalah resolusi circular dependency count-versus-workspace; tidak ada inventory hash yang dimutasi setelah ingestion.
4. **Validation+ingestion reparse:** validator membaca artifact dari awal lagi, membuktikan `artifactContentHash`, `artifactByteCount`, `correctionCount`, `correctionChainHash`, dan validation rules byte-equal dengan `input.survey`. Mismatch adalah `ingestion_count_mismatch` atau `ingestion_chain_mismatch` sesuai field yang berbeda; hash mismatch tetap `artifact_hash_mismatch`.
5. **Workspace prepare:** sink `prepareIngestion()` dipanggil setelah envelope/survey consistency valid. State `validation_failed` untuk artifact hash/rules yang sama fail closed; state untuk artifact hash/rules berbeda adalah `ingestion_state_conflict` dalam workspace yang sama.
6. **Correction semantic streaming:** setiap correction divalidasi ulang shape/order/scalar, lalu semantic validation indexed terhadap database sumber:
   - row `movements.id` harus ada;
   - `movements.item_id` harus sama dengan `itemId`;
   - semantic lookup movement wajib membaca minimum `id`, `item_id`, `type`, `qty`, `qty_scaled`, `unit_cost`, `unit_cost_minor`, `from_loc`, `to_loc`, `ref_id`, dan `reversal_of` dengan bigint read mode untuk integer columns;
   - physical exact-presence guard wajib berjalan sebelum correction eligibility: bila `movements.unit_cost_minor IS NOT NULL`, validation terminal `movement_already_exact` untuk correction itu, walaupun baseline legacy conversion `rejected` karena dirty/overscale/conflict;
   - hanya untuk null-exact row (`unit_cost_minor IS NULL`; istilah ini tidak menyiratkan apa pun tentang `qty_scaled`), row harus memenuhi deterministic repair-candidate classification section 4.2: baseline cost conversion `rejected`, quantity baseline usable, berada pada `scale_or_conflict_repair_candidate`, dan business/system-derived eligible; raw dirty predicate saja tidak cukup;
   - null-exact row baseline cost `converted` atau `null_preserved` invalid dengan `movement_not_cost_repair_candidate`; quantity missing/unconvertible/conflicted dan manual-input/type/sign/reversal ineligible pada null-exact row juga invalid dengan code yang sama;
   - `approvedBy` harus user aktif dengan role owner yang valid.
7. **Batch write:** setelah maksimum 512 correction terakumulasi, atau pada akhir array, sink `writeBatch()` menulis rows+checkpoint dalam satu transaction.
8. **Completion:** setelah correction terakhir, validator menghitung count/chain/hash akhir dan memanggil `completeIngestion()`. Hanya result dengan `ingestionComplete: true` yang dapat dipakai scan. Inventory archived final byte-identical dengan inventory pre-ingestion karena count memang diperoleh dari survey deterministic; bila ingestion gagal tidak ada success inventory/archive state.
9. **Failure write:** bila failure terdeteksi setelah ingestion dimulai, validator memanggil `failIngestion()` best-effort lalu melempar error. Failure sebelum workspace prepare tidak menulis workspace.

### 4.2 Deterministic repair-candidate classification exact

Raw predicate dirty legacy hanya discovery filter. Ia tidak boleh menjadi eligibility proof. Validator semantic dan scan runtime wajib memakai precedence machine-readable berikut:

| precedence | kondisi target movement | validation/scan consequence exact |
|---|---|---|
| 0 | `movements.id` tidak ada | `movement_not_found` |
| 1 | `movements.item_id` berbeda | `movement_item_mismatch` |
| 2 | physical `unit_cost_minor IS NOT NULL` | terminal `movement_already_exact`; owner-correction path berhenti sebelum eligibility, staging write, use-accounting owner-correction, atau overwrite apa pun |
| 3 | null-exact dan baseline cost `converted`/`null_preserved` | `movement_not_cost_repair_candidate`; ordinary conversion tetap baseline |
| 4 | null-exact dan baseline cost `rejected`, tetapi quantity usable predicate false (quantity baseline `rejected`, missing/unconvertible/conflicted, atau `effectiveQtyUnits` absent) | `movement_not_cost_repair_candidate` |
| 5 | null-exact, baseline cost `rejected`, quantity usable, tetapi structural/manual-input/type/sign/reversal/transfer-pair tidak eligible | `movement_not_cost_repair_candidate` |
| 6 | null-exact, baseline cost `rejected`, quantity usable, `scale_or_conflict_repair_candidate`, dan business/system-derived eligible | satu-satunya target owner-correction valid |

Guard precedence 2 adalah immutability invariant exact-existing evidence. Ia menang atas seluruh jalur owner-correction walaupun baseline conversion menghasilkan `rejected` karena legacy dirty/overscale/conflict, dan tetap menang walaupun `unitCostMinor` correction kebetulan sama dengan exact value existing. `movement_already_exact` adalah satu canonical code untuk semua target physical exact-existing; jangan memakai `movement_not_cost_repair_candidate` untuk kasus itu. `movement_not_cost_repair_candidate` hanya untuk null-exact rows yang bukan eligible repair candidate/type/manual/input-cost/ordinary convertible menurut aturan baseline-first. Dalam kontrak ini `null-exact` berarti `unit_cost_minor IS NULL`; ia tidak menyiratkan apa pun tentang `qty_scaled`.

Quantity evidence exact untuk sign/shape/eligibility:

| state | kriteria deterministic | `effectiveQtyUnits` / repair consequence |
|---|---|---|
| `quantity_exact_existing` | physical `qty_scaled IS NOT NULL`, dibaca bigint typed, int64, dan nonzero | `effectiveQtyUnits` adalah physical `qty_scaled`; repair-eligible hanya bila full baseline quantity outcome `already_exact` |
| `quantity_legacy_convertible` | `qty_scaled IS NULL` dan deterministic baseline conversion legacy `movements.qty` menghasilkan outcome `converted` | `effectiveQtyUnits` adalah exact units hasil conversion; ini keadaan normal pre-migration, bukan missing evidence |
| `quantity_missing_or_unconvertible` | tidak ada effective exact quantity karena legacy qty missing/unreadable/unsupported/overscale/int64 overflow atau exact qty malformed/zero/out-of-range | quantity evidence failure; row tidak repair-eligible |

Derivation deterministic untuk `effectiveQtyUnits`:

1. Bila physical `qty_scaled IS NOT NULL` dan value dibaca sebagai bigint typed valid int64 nonzero → state `quantity_exact_existing` dan `effectiveQtyUnits=qty_scaled`.
2. Otherwise, bila `qty_scaled IS NULL` dan deterministic baseline conversion legacy `movements.qty` menghasilkan outcome `converted` → state `quantity_legacy_convertible` dan `effectiveQtyUnits` adalah `exactUnits` conversion itu.
3. Otherwise → state `quantity_missing_or_unconvertible`; tidak ada `effectiveQtyUnits`.

Full baseline conversion `movements.qty` tetap dievaluasi dengan semantics EM6 yang sama, termasuk dual-evidence comparison terhadap `qty_scaled` bila exact value ada. **Quantity usable predicate exact** adalah true hanya untuk salah satu kondisi berikut:

1. state `quantity_exact_existing` dan full baseline quantity outcome `already_exact`; atau
2. state `quantity_legacy_convertible` (yang berarti baseline outcome `converted`).

Semua state/kombinasi lain — termasuk exact-existing dengan legacy conflict, exact malformed, quantity missing, scale violation, unsupported representation, atau int64 overflow — adalah quantity unusable dan tidak repair-eligible. `effectiveQtyUnits` diturunkan sebelum predicate ini untuk kebutuhan sign/shape diagnostic: physical `qty_scaled` valid bila ada; otherwise exact units conversion legacy bila `qty_scaled IS NULL` dan conversion berhasil. Bila state `quantity_exact_existing` tetapi baseline outcome `rejected` karena legacy dirty/conflict, physical exact value boleh dipakai untuk membaca sign diagnostic, tetapi row tetap tidak repair-eligible karena quantity migration sendiri fail closed. Bila `qty_scaled IS NULL` dan legacy `qty` convertible, sign/shape wajib dinilai dari exact units conversion tersebut. Semua comparison/arithmetic quantity memakai bigint exact, bukan `Number`/float.

Ordering classification untuk null-exact rows:

1. **Baseline cost conversion/classification first.** Setelah exact-presence guard menyatakan row null-exact, evaluasi `movements.unit_cost` dengan deterministic conversion semantics yang sama seperti scan EM6. Hasil baseline yang relevant adalah `converted`, `null_preserved`, atau `rejected` untuk row null-exact.
2. **Non-rejected terminal.** Null-exact baseline cost `converted` atau `null_preserved` bukan owner-correction domain. Scan memakai outcome baseline apa adanya, tidak memanggil correction lookup, dan artifact apa pun yang menarget row itu invalid semasa validation.
3. **Quantity gate.** Untuk null-exact baseline cost `rejected`, validator mengevaluasi `movements.qty` dengan deterministic baseline conversion semantics yang sama seperti scan EM6 dan menurunkan `effectiveQtyUnits` sesuai tabel quantity state. Quantity baseline `rejected`, missing, unconvertible, atau conflicted membuat row ineligible/outside-lane untuk owner-cost repair; `qty_scaled IS NULL` sendirian bukan missing evidence bila legacy `qty` convertible.
4. **Rejected is necessary but not sufficient.** Hanya null-exact baseline cost `rejected` dengan quantity usable yang dapat masuk classification cost repair. Dari row `rejected`, validator menentukan `scale_or_conflict_repair_candidate` hanya bila kegagalan berada pada domain cost legacy/conflict yang dapat direkonstruksi deterministic dari moving-average evidence; malformed structural evidence, quantity evidence failure, unsupported movement shape, atau input-cost fact manual bukan repair candidate automatic.
5. **Business eligibility v1.** Dengan `reconstructionMethod='moving_average_replay'`, cost harus system-derived dan sign/shape memakai `effectiveQtyUnits`:
   - eligible bila dibuktikan replay: `sale` outbound negative; `adjust` dengan `effectiveQtyUnits < 0`; `transfer` outbound/inbound dengan pair cost sama; `reversal` yang mereversal movement yang sendiri eligible;
   - tidak eligible/manual-owner-required: `purchase`; `adjust` dengan `effectiveQtyUnits > 0`; `bundle_out` (transformation cost memerlukan evidence model terpisah dan berada di luar `moving_average_replay` v1); reversal dari purchase/positive-adjust/manual-input-cost row; reversal tanpa `reversal_of` valid; row downstream `blocked_by_manual_input_cost`; row dengan missing/unconvertible/conflicted quantity evidence; row yang ordinary-convertible;
   - type/sign/shape exact: row harus memenuhi CHECK schema movement. `sale` eligible hanya outbound negative (`effectiveQtyUnits < 0`, `from_loc` ada, `to_loc` null); negative `adjust` memakai shape outbound yang sama. `transfer` eligible hanya outbound negative atau inbound positive yang dapat dipair deterministic pada `(item_id, ref_id)` dengan counterpart transfer berlawanan sign dan cost evidence sama. `reversal` harus memiliki `reversal_of` valid ke satu source movement dan shape sign/location yang sah menurut schema; eligibility cost reversal diwarisi dari source yang direversal. Shape type/sign/location yang melanggar CHECK atau pair transfer yang missing/ambiguous adalah structural failure, bukan cost-repair candidate.
6. **Artifact targeting rule.** Correction untuk null-exact row yang tidak memenuhi ketiga syarat — baseline cost `rejected`, quantity usable, dan business/system-derived eligible — gagal dengan `movement_not_cost_repair_candidate`. Detail diagnostic boleh menyebut kelas spesifik, tetapi machine code v1 tetap satu. Physical exact-existing tidak pernah sampai rule ini karena precedence 2.
7. **Scan order invariant.** Scan exact-presence-guard-first lalu baseline-first sama seperti validation. Correction lookup hanya untuk null-exact baseline cost `rejected` + quantity usable + eligible. Ordinary conversion tetap `converted`, tidak pernah `owner_corrected`; manual-input row tanpa correction tetap ordinary conversion `rejected` dan tidak dapat diselamatkan artifact v1. Physical exact-existing evidence tidak boleh ditulis ulang ke staging oleh correction path.

### 4.3 Duplicate detection tanpa map

Karena array wajib sorted numeric ascending oleh `movementId`, duplicate movementId akan adjacent. Validator menyimpan hanya previous `movementId` dan previous sequence. Numeric comparison wajib memakai `BigInt` atau comparator decimal-string exact; `Number` tidak boleh dipakai karena int64 dapat melebihi `Number.MAX_SAFE_INTEGER`. Ordering violation menghasilkan `correction_order_invalid`; duplicate menghasilkan `correction_duplicate_movement_id`. Tidak ada `Set`/`Map` seluruh movementId.

### 4.4 Resume/checkpoint validation

Crash setelah batch commit tetapi sebelum completion tidak boleh menyebabkan duplicate ingestion:

1. `prepareIngestion()` mengembalikan `lastCommittedCorrectionSequence` dan `correctionChainHash` committed.
2. Parser tetap membaca artifact dari awal untuk membuktikan byte canonical/hash penuh.
3. Untuk sequence yang sudah committed, validator tetap validate shape/order dan menghitung row chain, tetapi tidak mengulang insert atau semantic lookup. Pada setiap sequence yang merupakan akhir checkpoint committed, chain yang dihitung ulang wajib sama dengan checkpoint stored.
4. Untuk sequence setelah committed terakhir, semantic lookup penuh dan batch write dilanjutkan.
5. Bila stored chain/count berbeda, failure `ingestion_checkpoint_mismatch` atau `ingestion_chain_mismatch`; workspace harus diperlakukan suspect/quarantined oleh EM6 dan migration fail closed.

### 4.5 Validation failure states

| Stage | Code exact | Efek migration |
|---|---|---|
| reference/IO | `artifact_reference_missing`, `artifact_unreadable`, `artifact_too_large`, `artifact_hash_mismatch` | preflight validation gagal; artifact tidak dikonsumsi; scan tidak mulai |
| canonical/schema | `artifact_malformed_json`, `artifact_not_canonical_json`, `artifact_duplicate_key`, `artifact_unknown_field`, `artifact_kind_mismatch`, `artifact_unknown_format_version`, `validation_rules_version_mismatch` | validation gagal; artifact tidak dikonsumsi; scan tidak mulai |
| binding | `artifact_binding_mismatch` | validation gagal; artifact tidak dikonsumsi; scan tidak mulai |
| row shape/order | `corrections_missing_or_empty`, `correction_shape_invalid`, `correction_order_invalid`, `correction_duplicate_movement_id`, scalar noncanonical/out-of-range codes | validation gagal; batch partial tidak dapat dipakai; scan tidak mulai |
| proof/owner scalar | `reconstruction_method_unsupported`, `reconstruction_hash_invalid`, `approved_by_not_active_owner` | validation gagal; scan tidak mulai |
| semantic row | `movement_not_found`, `movement_item_mismatch`, `movement_already_exact`, `movement_not_cost_repair_candidate` | validation gagal; scan tidak mulai |
| workspace ingestion | `ingestion_workspace_missing`, `ingestion_state_conflict`, `ingestion_checkpoint_mismatch`, `ingestion_count_mismatch`, `ingestion_chain_mismatch` | fail closed; workspace suspect/quarantined sesuai state EM6; scan tidak boleh memakai partial rows |
| fixture misuse | `fixture_map_budget_exceeded` | helper fixture gagal; production path tidak boleh fallback |
| post-scan use accounting | `correction_unused` | migration gagal sebagai shaped EM6 failure `owner_correction_use_accounting_failed` pada transisi `conversion_evaluated -> owner_correction_use_accounting_failed`; artifact tidak dikonsumsi; `reportHash=null`; `archive=null`; workspace terminal menyimpan diagnostic use-accounting |

Row dirty yang tidak memiliki correction **bukan** validation failure artifact. Ia tetap conversion row rejection normal (`rejected`) dan migration fail closed sesuai posture EM6. Beda ini penting: artifact sah tidak menyelamatkan row yang tidak tercakup.

## 5. Workspace logical schema dan checkpoint contract

Schema berikut adalah logical contract normatif untuk workspace SQLite EM6. Nama fisik harus exact; detail SQLite yang tidak relevan secara semantic boleh disesuaikan hanya bila invariant tetap terbukti.

```sql
CREATE TABLE owner_corrections (
  correction_sequence INTEGER PRIMARY KEY CHECK (correction_sequence >= 0),
  movement_id INTEGER NOT NULL CHECK (movement_id > 0),
  item_id INTEGER NOT NULL CHECK (item_id > 0),
  unit_cost_minor INTEGER NOT NULL CHECK (unit_cost_minor >= 0),
  reconstruction_method TEXT NOT NULL CHECK (reconstruction_method = 'moving_average_replay'),
  reconstruction_evidence_hash TEXT NOT NULL CHECK (length(reconstruction_evidence_hash) = 64),
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  artifact_content_hash TEXT NOT NULL CHECK (length(artifact_content_hash) = 64),
  validation_rules_version TEXT NOT NULL,
  canonical_correction_json TEXT NOT NULL,
  correction_row_hash TEXT NOT NULL CHECK (length(correction_row_hash) = 64),
  validation_state TEXT NOT NULL DEFAULT 'validated' CHECK (validation_state = 'validated'),
  scan_use_state TEXT NOT NULL DEFAULT 'pending' CHECK (scan_use_state IN ('pending', 'used')),
  used_in_scan_batch INTEGER
);

CREATE UNIQUE INDEX owner_corrections_movement_idx
  ON owner_corrections(movement_id);

CREATE TABLE owner_correction_ingestion_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  artifact_content_hash TEXT NOT NULL CHECK (length(artifact_content_hash) = 64),
  validation_rules_version TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('ingesting', 'validated', 'validation_failed', 'failed')),
  corrections_ingested INTEGER NOT NULL CHECK (corrections_ingested >= 0),
  last_correction_sequence INTEGER,
  correction_chain_hash TEXT NOT NULL CHECK (length(correction_chain_hash) = 64),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  failed_at TEXT,
  failure_class TEXT CHECK (failure_class IS NULL OR failure_class IN ('validation', 'operational')),
  failure_code TEXT,
  failure_detail TEXT
);

CREATE TABLE owner_correction_ingestion_checkpoints (
  checkpoint_sequence INTEGER PRIMARY KEY CHECK (checkpoint_sequence >= 0),
  first_correction_sequence INTEGER NOT NULL,
  last_correction_sequence INTEGER NOT NULL,
  batch_correction_count INTEGER NOT NULL CHECK (batch_correction_count BETWEEN 1 AND 512),
  corrections_ingested INTEGER NOT NULL,
  correction_chain_hash TEXT NOT NULL CHECK (length(correction_chain_hash) = 64),
  checkpoint_hash TEXT NOT NULL CHECK (length(checkpoint_hash) = 64),
  created_at TEXT NOT NULL
);
```

Logical diagnostic table untuk post-scan use-accounting failure:

```sql
CREATE TABLE owner_correction_use_accounting_failure (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  artifact_content_hash TEXT NOT NULL CHECK (length(artifact_content_hash) = 64),
  validation_rules_version TEXT NOT NULL,
  correction_count INTEGER NOT NULL,
  used_correction_count INTEGER NOT NULL,
  unused_correction_count INTEGER NOT NULL,
  first_unused_movement_id INTEGER NOT NULL,
  diagnostic_hash TEXT NOT NULL CHECK (length(diagnostic_hash) = 64),
  created_at TEXT NOT NULL
);
```

Invariant table diagnostic: `correction_count = used_correction_count + unused_correction_count`, `unused_correction_count > 0`, dan `first_unused_movement_id` adalah `movement_id` terkecil dalam `ORDER BY correction_sequence` yang masih `scan_use_state='pending'`. `diagnostic_hash` mengikat canonical object `em6-owner-correction-use-accounting-diagnostic/v1` dengan field yang sama dalam bentuk camelCase; table adalah forensic detail, bukan archive/report authority.

Invariant:

- Tidak adanya row singleton di `owner_correction_ingestion_state` berarti logical state `not_started`; row singleton hanya menyimpan persistent states `ingesting`, `validated`, `validation_failed`, atau `failed`.
- `movement_id` unique secara fisik dan juga sudah dibuktikan sorted/no-duplicate secara streaming.
- `canonical_correction_json` adalah canonical byte/object correction persis seperti di artifact, tanpa `evidenceHash` tambahan. Field ini disimpan untuk audit/replay, bukan untuk re-materialisasi heap production.
- `correction_row_hash = sha256_hex(canonical_correction_json bytes)`.
- `chain_0` adalah state sebelum correction apa pun: `sha256_hex(bytes UTF-8 dari string exact 'movement-cost-owner-corrections-chain/v1\0')`; nilai lowercase hex exact-nya adalah `9f4e667d5c983bd2439658cb3f095b78bf9a55f0793888415e03a7fd57b6fd34`. SQL/TS initial state memakai `correctionChainHash=chain_0` dan `lastCommittedCorrectionSequence=null` ketika belum ada batch committed.
- Untuk correction zero-based sequence `s >= 0`, state setelah correction itu adalah `chain_{s+1} = sha256_hex(bytes UTF-8 dari chain_s concatenated dengan bytes UTF-8 dari correction_row_hash_s)`. Baik `chain_s` maupun `correction_row_hash_s` dimasukkan sebagai **64-byte ASCII/UTF-8 lowercase hex text** (total input 128 byte), bukan decoded raw digest bytes. `correctionChainHash` yang disimpan pada checkpoint/summary adalah `chain_{correctionsIngested}` dalam lowercase hex.
- `checkpoint_hash` adalah `sha256_hex` atas canonical UTF-8 bytes `movement-cost-owner-corrections-checkpoint-json/v1` dari object logical berikut, tanpa timestamps volatile. Canonicalizer ini memakai aturan byte yang sama dengan artifact v1 (UTF-16 key ordering, no insignificant whitespace, JSON.stringify number/string escaping, no trailing newline), dengan root `algorithm` sebagai domain separator:

```ts
{
  algorithm: 'movement-cost-owner-corrections-checkpoint-json/v1',
  formatVersion: 1,
  checkpointSequence,
  artifactContentHash,
  validationRulesVersion,
  firstCorrectionSequence,
  lastCorrectionSequence,
  batchCorrectionCount,
  correctionsIngested,
  correctionChainHash,
}
```

- `writeBatch()` wajib atomic: correction rows batch, append checkpoint row, dan update singleton state commit atau rollback bersama.
- Partial rows tanpa checkpoint/singleton update dianggap corruption; accessor tidak boleh menganggap ingestion complete.
- Workspace rows tidak dihapus selama run. Retention/quarantine mengikuti EM6 R3-02/R3-03.

### 5.1 Transaction ownership exact

1. `prepareIngestion(session)` adalah ingestion transaction owner untuk initialization/transition. Method ini tidak dipanggil di dalam outer transaction. Bila state absent, ia membuka satu short write transaction yang men-insert singleton `ingesting` (`corrections_ingested=0`, `last_correction_sequence=NULL`, `correction_chain_hash=chain_0`) lalu commit. Bila state ada, method melakukan verification dan transisi legal pada transaction yang sama bila transisi diperlukan.
2. `writeBatch(batch)` adalah transaction owner untuk satu batch. Caller tidak boleh berada dalam transaction. Rows batch + checkpoint row + singleton update wajib commit/rollback bersama. Bila batch yang sama persis sudah committed (crash-after-commit/before-observe), method idempotently no-op setelah membuktikan row/checkpoint/chain equality; sequence sama dengan content berbeda adalah `ingestion_checkpoint_mismatch`.
3. `completeIngestion(summary)` adalah transaction owner untuk completion. Ia membuktikan count, no-gap sequence, last committed row, final checkpoint chain, artifact hash, dan validation-rules version. Pada `validated` dengan summary byte-equal ia idempotent no-op; mismatch adalah `ingestion_count_mismatch`/`ingestion_chain_mismatch`/`ingestion_state_conflict` sesuai field. Hanya completion sukses yang mengubah state menjadi `validated` dan mengisi `completed_at`.
4. `failIngestion(failure)` adalah best-effort transaction owner. `failureClass='validation'` menulis `validation_failed`; `failureClass='operational'` menulis `failed`; keduanya mengisi `failed_at`, `failure_class`, `failure_code`, dan detail bounded. Method tidak menghapus committed rows/checkpoints. Bila state sudah `validated`, ia conflict dan tidak boleh menurunkan state. Bila write failure itu sendiri gagal, workspace tetap suspect dan caller fail closed.
5. Accessor scan `markUsed()` berbeda ownership: ia **bukan** transaction owner dan wajib dipanggil di dalam transaction batch scan EM6. `assertAllUsed()` adalah aggregate read-only; EM6 owner yang men-transisikan workspace terminal `owner_correction_use_accounting_failed` bersama diagnostic row.

### 5.2 Ingestion state-machine exact

`same validationRulesVersion` berarti byte-equal dengan session. Untuk artifact canonical v1, `validationRulesVersion` adalah bagian byte artifact, sehingga kombinasi same artifact hash + different validationRulesVersion seharusnya impossible; bila terobservasi, itu implementation/binding corruption dan fail closed, bukan compatibility path.

| Existing state | same hash / same rules | same hash / different rules | different hash / same rules | different hash / different rules |
|---|---|---|---|---|
| absent (`not_started`) | initialize `ingesting` dan lanjutkan validation | initialize `ingesting` dan lanjutkan validation (tidak ada previous rules untuk dibandingkan) | initialize `ingesting` dan lanjutkan validation | initialize `ingesting` dan lanjutkan validation |
| `ingesting` | verify committed prefix/checkpoint/chain, lanjutkan sequence berikutnya | impossible-by-content; `ingestion_state_conflict` | `ingestion_state_conflict`; workspace tidak boleh diganti artifact | `ingestion_state_conflict`; workspace tidak boleh diganti artifact |
| `validated` | re-read artifact penuh untuk hash/canonical proof, verify count/chain, idempotent success tanpa reinsert | impossible-by-content; `ingestion_state_conflict` | `ingestion_state_conflict` | `ingestion_state_conflict` |
| `validation_failed` | terminal deterministic validation failure; no retry dalam workspace yang sama | impossible-by-content; `ingestion_state_conflict` | `ingestion_state_conflict`; artifact baru memerlukan data binding/workspace baru | `ingestion_state_conflict`; artifact baru memerlukan data binding/workspace baru |
| `failed` | verify committed prefix/checkpoint/chain; transisi kembali `ingesting` dan resume operational retry | impossible-by-content; `ingestion_state_conflict` | `ingestion_state_conflict`; artifact baru memerlukan data binding/workspace baru | `ingestion_state_conflict`; artifact baru memerlukan data binding/workspace baru |

Invariant tambahan: state absent tetapi rows/checkpoints orphan ada adalah corruption (`ingestion_state_conflict` atau quarantine EM6), bukan fresh start. `validation_failed` terminal karena artifact/input invalid deterministic. `failed` operational dapat di-resume hanya untuk hash/rules yang sama setelah chain verification; ia bukan silent retry unlimited dan setiap attempt tetap tunduk workspace locking/fencing EM6.

## 6. Interaction exact dengan EM6 scan, staging, report, dan digest

### 6.1 Ordering pipeline

1. Artifact reference hash dipakai sebagai pending input digest saat workspace/data-binding bootstrapping. Validator kemudian wajib membuktikan actual byte hash sama; mismatch membuat binding/workspace invalid.
2. Ingestion owner-correction selesai sebelum conversion scan dimulai.
3. Scan `movements` berjalan row-major `ORDER BY id` dan menjalankan physical exact-presence guard sebelum baseline conversion/classification `movements.unit_cost`. Row dengan `unit_cost_minor IS NOT NULL` tidak pernah lookup owner-correction dan tidak pernah ditulis ulang correction, walaupun baseline outcome `rejected` karena legacy dirty/overscale/conflict.
4. Untuk null-exact row, scan menjalankan baseline cost conversion/classification dan baseline quantity evaluation terlebih dahulu. Saat owner-correction artifact present, batch scan `movements` juga membaca minimum `type`, `item_id`, `qty`, `qty_scaled`, `unit_cost`, `unit_cost_minor`, `from_loc`, `to_loc`, `ref_id`, dan `reversal_of` sebagai conversion-necessary gate fields; field ini tidak mengubah source-hash boundary EM6. Lookup owner-correction hanya terjadi bila baseline cost outcome `rejected`, quantity usable predicate true, dan row eligible menurut section 4.2.
5. Bila null-exact baseline `converted`/`null_preserved`, scan memakai outcome baseline itu dan tidak melakukan lookup. Ordinary conversion tetap `converted`, tidak pernah `owner_corrected`. Exact-existing baseline `already_exact` juga tidak melakukan lookup; exact-existing baseline `rejected` tetap ordinary conversion failure dan migration fail closed.
6. Bila null-exact baseline cost `rejected` + quantity usable + eligible dan correction ada, scan memakai correction, mengisi outcome `owner_corrected`, dan memanggil `markUsed(movementId, scanBatchSequence)` dalam transaction batch scan yang sama.
7. Bila null-exact baseline cost `rejected` + quantity usable + eligible tetapi correction tidak ada, row tetap `rejected` dan EM6 fail closed. Bila baseline cost `rejected` tetapi quantity missing/unconvertible/conflicted atau manual-input/type/sign/reversal ineligible, row juga tetap ordinary conversion `rejected`; artifact tidak boleh mencakupnya.
8. Setelah conversion scan selesai dan sebelum staging projection/archive writing/final write, `accessor.assertAllUsed()` wajib dipanggil. `correction_unused` menggagalkan migration sebagai `owner_correction_use_accounting_failed`.

### 6.2 Outcome/report shape exact

`CleansingOutcome` menjadi:

```ts
export type CleansingOutcome =
  | 'converted'
  | 'already_exact'
  | 'null_preserved'
  | 'rejected'
  | 'owner_corrected';
```

`ExactMoneyCleansingRowReport` memperoleh optional sparse fields:

```ts
readonly ownerCorrectionEvidenceHash?: string;
readonly reconstructionEvidenceHash?: string;
```

Ketentuan sparse exact: kedua property **harus ada** hanya ketika field report exact `outcome === 'owner_corrected'`; untuk semua outcome lain kedua key harus absent, bukan `null` dan bukan `undefined` serialized. Nilai `ownerCorrectionEvidenceHash` adalah artifact content hash, sedangkan `reconstructionEvidenceHash` adalah proof hash per-row.

`ExactMoneyCleansingColumnReport` memperoleh required field:

```ts
readonly ownerCorrectedCount: number;
```

Field ini ada untuk semua column reports, bernilai `0` bila tidak applicable. Count invariant exact:

```text
scannedCount = convertedCount + alreadyExactCount + nullPreservedCount + rejectedCount + ownerCorrectedCount
```

### 6.3 Staging exact

Untuk `exact_money_em6_movement_staging`:

- `conversion_status='owner_corrected'` bila salah satu field row movement menghasilkan outcome `owner_corrected` pada null-exact row. Status ini memiliki precedence di atas `converted` untuk null-exact row; ia tidak pernah menimpa physical exact-existing row. `rejected` tetap mencegah staging success path.
- `unit_cost_minor` berisi `unitCostMinor` correction sebagai integer minor hanya untuk `owner_corrected` null-exact row. Untuk exact-existing row yang baseline `already_exact`, staging memakai physical `unit_cost_minor` existing; correction tidak boleh menggantinya. Exact-existing row yang baseline `rejected` tidak masuk success staging path.
- `source_row_hash` tetap hash row sumber legacy apa adanya dan tidak berubah karena correction.
- `exact_row_hash` dihitung dari output exact setelah correction, menggunakan grouping/hash existing `exactGroupOutputHash`.
- EM7 dan verifier berikutnya membaca cryptographic linkage staging/report EM6; mereka tidak memvalidasi ulang artifact owner-correction yang sudah single-use/bound pada EM6.

### 6.4 Digest/binding consequences

- `artifactHashes.movement_cost_owner_corrections = artifactContentHash` bila artifact ada. Key absent bila artifact tidak ada; jangan serialize key sebagai null.
- Artifact content hash ikut dalam input evidence/content digests yang membentuk `em6_data_binding_hash`.
- Report row/column canonical shape berubah post-WS-01 karena `ownerCorrectedCount` dan conditional provenance fields. Karena itu golden digest baseline yang sah untuk WS-02 adalah baseline **post-WS-01**, sesuai XG-03/R3-15.
- Conditional provenance fields tidak berubah untuk row non-`owner_corrected`; karena canonical serializer menghilangkan absent keys, row tersebut tidak memperoleh byte tambahan.
- `ownerCorrectedCount` pada column summaries juga masuk manifest/range summaries EM6 bila implementasi WS-02 memproyeksikan column count yang sama.

### 6.5 Input inventory dan conversion-spec exact

R3 §2.2.2 sudah menyediakan rumah inventory untuk owner-correction movement cost. Untuk menutup ambiguity implementasi, field inventory canonical v1 memakai shape exact berikut:

```ts
movementCostOwnerCorrections: {
  present: boolean;
  artifactKind: 'movement_cost_owner_corrections' | null;
  formatVersion: 1 | null;
  validationRulesVersion: 'movement-cost-owner-corrections-validation/v1' | null;
  artifactContentHash: string | null;
  correctionCount: number | null;
}
```

Ketentuan:

- Bila artifact tidak dilampirkan: `present=false` dan semua field provenance lain explicit `null`; jangan omit key ini dari inventory v1.
- Bila artifact dilampirkan dan ingestion selesai: `present=true`, semua field non-null, dan `correctionCount` adalah count hasil ingestion/validation, bukan estimasi parser.
- `artifactContentHash` di inventory adalah byte hash artifact yang sama dengan key `artifactHashes.movement_cost_owner_corrections`.
- Karena shape ini sudah dinyatakan dalam amendment kontrak, implementasi tidak boleh menambah field inventory lain yang memengaruhi migration tanpa owner-approved versioning/golden-vector amendment sesuai R3-07.
- Pada conversion-spec `em6-conversion-spec/v1`, kolom `movements.unit_cost` membawa `ownerCorrectionSemanticsVersion='movement-cost-owner-corrections-validation/v1'`. Kolom lain mengikuti shape serializer conversion-spec existing; amendment ini tidak mengubah nilai mereka.

### 6.6 Post-scan owner-correction use-accounting failure exact

`correction_unused` adalah invariant failure internal/input-consistency, bukan row conversion rejection. Mapping terminalnya mengikuti amendemen additive EM6:

1. Detection terjadi tepat setelah conversion scan bersih dan sebelum staging projection/archive writing. Implementation yang baru mengecek setelah archive writing adalah architecture violation; bila partial archive sudah ada karena violation itu, failure menjadi quarantine, bukan normal use-accounting class.
2. Workspace transition exact `conversion_evaluated -> owner_correction_use_accounting_failed`; state ini terminal.
3. Tidak ada canonical migration failure report untuk condition ini. `reportHash=null`; tidak ada report digest conversion/cross; implementation dilarang mensintesis row palsu agar digest ada.
4. Tidak ada evidence archive/manifest yang ditulis atau diseal untuk condition ini. Error summary `archive=null`. Diagnostic evidence adalah workspace terminal plus row singleton `owner_correction_use_accounting_failure`.
5. Error public exact adalah `ExactMoneyEm6MigrationFailureError` envelope dengan `failureKind='owner_correction_use_accounting_failed'` dan summary fields pada amendemen EM6 section 6.4. Raw `ExactMoneyMovementCostOwnerCorrectionValidationError` tidak boleh escape ke caller production.
6. Artifact tidak dikonsumsi. Retry setelah terminal failure memerlukan artifact/input berubah sehingga data binding dan workspace baru. Crash sebelum terminal state write mengulang `assertAllUsed()` deterministic; crash setelah terminal state write mengembalikan shaped failure yang sama tanpa melanjutkan scan/archive.

Scope exact amendemen additive EM6 yang diizinkan untuk menutup taxonomy ini hanya: penambahan failure kind/state `owner_correction_use_accounting_failed`, transition terminal `conversion_evaluated -> owner_correction_use_accounting_failed`, error summary/envelope shape untuk class itu, referensi logical diagnostic workspace table, dan fault-injection expectation terkait. Amendemen itu **tidak** mengubah conversion algorithm, report digest algorithm, archive canonical/chunking format, final transaction semantics, artifact consumption semantics, scale harness thresholds, atau owner gate.

## 7. Memory dan complexity contract

Misalkan:

- `N` = jumlah correction dalam artifact;
- `A` = byte file artifact, `A <= 1 MiB` untuk v1;
- `B = 512` = max correction per ingestion batch;
- `M` = jumlah rows movements;
- `D` = jumlah dirty rows yang memerlukan lookup.

Kewajiban production:

1. Tidak ada `ReadonlyMap`, `Map`, `Set`, array total, object keyed total, atau live semantic collection lain yang berisi semua correction.
2. Parser boleh memakai tokenizer streaming dengan memory `O(1)` per token atau boleh menyimpan raw byte artifact untuk canonical proof. Dalam kasus terburuk raw input buffer menambah `O(A)` bounded `<=1 MiB`; itu bukan semantic materialization `O(N)`.
3. Semantic correction live selama ingestion maksimum `O(B)` plus metadata constant. Karena `B` constant 512, heap correction semantic tidak ber grows linearly with `N`.
4. Workspace disk dan SQLite index adalah `O(N)`; itu disengaja dan durable, bukan heap.
5. Lookup per correction memakai unique index B-tree: expected `O(log N)` page lookup per key. Total lookup scan tambahan `O(D log N)` worst-case index probing, tanpa heap `O(N)`. Implementasi boleh memakai bounded batch/keyset merge bila ordering scan memungkinkan, tetapi tidak boleh materializing seluruh correction.
6. Ingestion semantic validation memakai indexed source lookups, sehingga waktu `O(N log M)` dan memory `O(B)`.
7. Compatibility fixture map adalah `O(N)` dan hard cap 1024 rows; ia tidak dapat digunakan untuk production runtime atau scale harness.

## 8. Backward compatibility fixture boundary

1. Existing sale-split `ownerSplitCorrections` `ReadonlyMap` tetap tidak berubah; amendment ini tidak membuka atau menutup pekerjaan EM7 sale-split.
2. Movement-cost production contract tidak mengizinkan `ownerMovementCostCorrections` pada `ValidatedExactMoneyExecutionArtifacts` sebagai map total.
3. Hanya helper fixture berikut yang boleh materializing map:

```ts
export interface ExactMoneyMovementCostOwnerCorrectionFixtureWorkspace {
  readonly workspace: ExactMoneyMovementCostOwnerCorrectionWorkspacePort;
  readonly ownerMovementCostCorrections: ReadonlyMap<string, ExactMoneyMovementCostOwnerCorrection>;
}

export function createBoundedMovementCostOwnerCorrectionFixtureWorkspace(options?: {
  readonly maxRows?: number;
}): ExactMoneyMovementCostOwnerCorrectionFixtureWorkspace;
```

4. `maxRows` default/exact maximum adalah `MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS` (`1024`). Nilai lebih besar atau artifact dengan lebih banyak correction membuat helper throw `fixture_map_budget_exceeded`.
5. Helper hanya boleh dipakai di unit/golden/small-characterization fixtures. Production runtime, migration production path, benchmark/scale harness, dan EM6 streaming implementation tidak boleh memakai helper ini.
6. Implementasi WS-01/WS-02 wajib menambahkan static consistency guard atau test arsitektur yang memastikan `ownerMovementCostCorrections` tidak direferensikan production runtime di luar helper fixture/test.
7. Pinned artifact existing `ops/em6-canonical-characterization/em6-small-fixture-digest-baseline.json` adalah authority historis pre-WS-01 sesuai R3-15 dan tidak boleh diedit diam-diam oleh lane implementation. Karena WS-01 mengubah report shape (`ownerCorrectedCount` dan conditional provenance), baseline machine-readable baru harus dibuat dari implementation post-WS-01 dan diratifikasi sebagai scalar authority pengganti untuk WS-02. Static consistency test tetap wajib membuktikan success fixture `schemaVersionBefore=25`/`schemaVersionAfter=901` dan conversion failure `25/25`.
8. Golden vectors small-fixture dapat memakai helper compatibility, tetapi golden digest post-WS-01 harus juga diverifikasi melalui workspace accessor path. Digest dari helper map tidak boleh menjadi satu-satunya bukti production memory contract.

## 9. Golden vector contract

Implementasi WS-01 wajib menambahkan golden vectors di `ops/ws01-streaming-contract/golden-vectors.json` dan test pembaca di `tests/exact-money-ws01-owner-correction-contract.test.ts`. File vector adalah test evidence, bukan production artifact. Nilai digest harus diisi implementation dan tidak boleh placeholder.

Katalog minimum exact:

| Vector id | Input/assertion wajib |
|---|---|
| `artifact-canonical-minimal-v1` | satu correction valid; byte canonical exact; `artifactContentHash`, row hash, chain hash, checkpoint hash recorded |
| `artifact-order-numeric-2-before-10-v1` | corrections `movementId` `2` lalu `10`; membuktikan numeric ordering, bukan lexical |
| `artifact-unicode-reason-v1` | `reason` mengandung Unicode/non-ASCII; canonical byte escaping exact `JSON.stringify` |
| `artifact-zero-cost-v1` | `unitCostMinor='0'` valid dan disimpan sebagai integer `0` |
| `scan-owner-corrected-report-v1` | satu row dirty terkoreksi; outcome `owner_corrected`; sparse provenance keys present; `ownerCorrectedCount=1`; staging status/hash exact |
| `scan-no-correction-report-v1` | fixture tanpa artifact; semua `ownerCorrectedCount=0`; provenance keys absent pada seluruh rows |
| `scan-dirty-unrejected-report-v1` | row dirty tanpa correction tetap `rejected`; failure report digest baseline post-WS-01 |
| `workspace-resume-v1` | dua batch committed, simulated crash sebelum completion, resume tidak duplicate/gap dan chain/checkpoint parity exact |
| `artifact-int64-first-unrepresentable-v1` | `movementId='9007199254740993'` (`Number.MAX_SAFE_INTEGER + 2`, positive integer pertama yang tidak representable exact sebagai JS `Number`), `itemId='9007199254740994'`; insert/lookup/order exact tanpa precision drift |
| `artifact-int64-max-cost-v1` | `unitCostMinor='9223372036854775807'` valid pada wire/canonical hash dan tersimpan bigint exact |
| `validation-rejects-ordinary-convertible-v1` | artifact mencakup null-exact row baseline `converted`; validation gagal `movement_not_cost_repair_candidate` |
| `validation-rejects-manual-input-cost-v1` | artifact mencakup null-exact purchase atau positive adjust/manual-input-cost row; validation gagal `movement_not_cost_repair_candidate` |
| `validation-rejects-exact-existing-dirty-v1` | artifact mencakup row physical exact-existing yang legacy dirty/overscale/conflict; validation terminal `movement_already_exact`; correction tidak ditulis/dipakai dan exact value tidak berubah |
| `scan-effective-legacy-quantity-v1` | chain item dengan purchase inbound valid `qty=2`, `unit_cost=10` convertible, lalu null-exact sale outbound valid dengan `qty_scaled IS NULL`, legacy `qty=-1.5` convertible menjadi `effectiveQtyUnits=-1500000`, dan legacy `unit_cost=12.345` scale 3 dirty/overscale; discovery menemukan sale target, validation/scan memakai effective quantity, replay business rules lolos, dan correction `unitCostMinor='1000'` dapat menjadi `owner_corrected` |
| `validation-rejects-unconvertible-quantity-v1` | null-exact row dengan legacy `qty=-1.0000001` scale 7 sehingga unconvertible pada quantity scale 6 dan `unit_cost=12.345` dirty; validation terminal `movement_not_cost_repair_candidate`; scan/plan classification `quantity_missing_or_unconvertible` |

Generator vector harus menyimpan input JSON literal atau generator deterministic yang cukup untuk mereproduksi byte, hash, dan expected report. Digest pre-WS-01 tidak boleh dipakai sebagai expected post-WS-01 kecuali test compatibility membuktikan perbedaan shape yang disengaja.

## 10. Negative/security test contract

Minimum wajib:

1. byte cap `1 MiB + 1` -> `artifact_too_large`;
2. sha256 reference mismatch -> `artifact_hash_mismatch`;
3. JSON malformed/truncated -> `artifact_malformed_json`; byte valid-JSON tetapi noncanonical karena whitespace, key order, trailing newline, number spelling, atau escaping berbeda -> `artifact_not_canonical_json`;
4. duplicate JSON object key -> `artifact_duplicate_key`;
5. unknown root/body/correction field -> `artifact_unknown_field`;
6. kind/version/rules mismatch -> corresponding exact failure;
7. corrections missing/empty -> `corrections_missing_or_empty`;
8. corrections unsorted (`10` sebelum `2`) -> `correction_order_invalid`;
9. duplicate movementId adjacent atau non-adjacent -> ordering/duplicate failure exact;
10. noncanonical IDs/cost, leading zero, negative cost, atau int64 overflow -> scalar failure exact;
11. unsupported reconstruction method/hash malformed -> exact failure;
12. approvedBy nonexistent/inactive/non-owner -> `approved_by_not_active_owner`;
13. unknown movement -> `movement_not_found`;
14. wrong item -> `movement_item_mismatch`;
15. target row physical exact-existing, termasuk exact-existing dengan legacy dirty/overscale/conflict yang baseline-nya `rejected` dan termasuk correction yang nilainya sama dengan exact existing -> terminal `movement_already_exact`; exact value tidak overwritten;
16. null-exact target row ordinary-convertible/null-preserved, purchase, positive adjust/manual-input-cost, reversal dari manual-input row, downstream blocked manual input, malformed reversal, atau ambiguous/missing transfer pair -> `movement_not_cost_repair_candidate`;
17. crash mid-batch -> rollback batch penuh, tidak ada partial row tanpa checkpoint;
18. crash after committed checkpoint sebelum completion -> resume skip committed rows tanpa duplicate dan chain parity;
19. tamper workspace correction row/checkpoint/state -> `ingestion_checkpoint_mismatch` atau `ingestion_chain_mismatch` dan scan tidak boleh lanjut;
20. correction validated tetapi tidak digunakan scan -> `correction_unused` dibungkus sebagai `owner_correction_use_accounting_failed` sebelum staging/archive/final write; reportHash/archive null dan tidak ada raw exception escape;
21. fixture helper >1024 rows -> `fixture_map_budget_exceeded`;
22. static scan/guard membuktikan production runtime tidak membuat total movement-cost `ReadonlyMap`;
23. accessor/verifier truncation/corruption mengikuti posture EM6: fail closed, bukan silent partial read;
24. sparse provenance negative: key `ownerCorrectionEvidenceHash`/`reconstructionEvidenceHash` harus absent pada outcome non-`owner_corrected` dan tidak muncul sebagai null/undefined dalam canonical bytes;
25. int64 boundary: ordering/insert/lookup untuk movement/item/cost di atas `Number.MAX_SAFE_INTEGER` tidak memakai `Number` dan tidak precision-drifting; reversed pair `9007199254740994` sebelum `9007199254740993` gagal ordering exact. Label vector exact untuk nilai itu adalah first-unrepresentable/`Number.MAX_SAFE_INTEGER + 2`, bukan max-safe-plus-one.
26. quantity negative boundary: null-exact row dengan `qty_scaled IS NULL` tetapi legacy `qty` convertible tidak boleh ditolak hanya karena exact column null; row dengan legacy quantity unconvertible/overscale atau exact quantity malformed/conflicted -> `movement_not_cost_repair_candidate` dan tidak ada correction writeback.

## 11. Acceptance measurements

Implementation tidak boleh menyatakan memory bounded hanya dari inspeksi. Minimal evidence berikut wajib dikumpulkan dan dilampirkan pada review implementation:

1. **Parser/ingestion scaling:** synthetic artifacts valid pada beberapa titik `N` yang feasible dalam 1 MiB (misalnya compact rows sekitar 100, 1.000, 5.000, dan `Nmax` yang muat). Catat `N`, `A`, `peak_rss_bytes`, `heap_used_bytes`, `heap_total_bytes`, `external_bytes`, `array_buffers_bytes`, elapsed ms, dan workspace bytes.
2. **Semantic live entries instrumentation:** counter test-only membuktikan jumlah correction object live per batch tidak pernah melebihi `512` di luar raw input buffer/tokenizer internals.
3. **Index proof:** `EXPLAIN QUERY PLAN` untuk `getByMovementId` menunjukkan search memakai `owner_corrections_movement_idx`, bukan full table scan.
4. **Batch atomicity:** fault-injection test membuktikan rows+checkpoint+state commit/rollback bersama.
5. **Resume measurement:** resume setelah checkpoint tidak mengulang insert committed rows; counters unique-conflict harus nol.
6. **Scan integration:** fixture row-major movement scan memakai accessor per key atau bounded batch dan mempertahankan digest golden.
7. **Scale delegation:** full EM6 scale acceptance 100k/250k/500k/1M tetap milik WS-02. WS-01 implementation harus membuktikan kontrak ini tidak memperkenalkan total materialization, tetapi tidak boleh mengklaim acceptance skala EM6 sebelum WS-02 harness berjalan.
8. **Static memory guard:** test/guard membuktikan tidak ada construction `new Map`/`ReadonlyMap` total untuk movement-cost correction pada production validator/accessor/scan path.
9. **Verification:** `npm run verify` hijau pada implementation lane. Kegagalan harus dicatat exact dan tidak boleh dianggap acceptance.

Tidak ada numeric production memory threshold baru yang diputuskan di dokumen ini. Angka acceptance produksi tetap keputusan owner/program pada gate implementation/WS-02; yang dibekukan di sini adalah complexity, instrumentation, dan pelarangan total materialization.

## 12. Sequencing dan gate boundary

1. Dokumen ini adalah candidate amendment untuk XG-03/C-11. Ia tidak meratifikasi dirinya sendiri.
2. Owner freeze implementation tetap berlaku sampai Patrick secara eksplisit membukanya.
3. WS-02/EM6 streaming coding tidak boleh mulai hanya karena dokumen ini ada. Precondition tetap: amendment ini diratifikasi owner dan WS-01 implementation yang menyediakan validator/adaptor contract ini selesai atau secara eksplisit diizinkan owner sesuai keputusan sequencing.
4. Jika final WS-01 implementation tetap mengekspos production total `ReadonlyMap` untuk movement-cost corrections, WS-02 harus STOP dan eskalasi; itu adalah residual gate G-R3-B.
5. Dokumen ini tidak memutuskan apakah production migration memakai path legacy EM6 sebelum WS-02. Itu keputusan owner/program. Yang diputuskan di sini hanya bahwa production-scale movement-cost correction tidak boleh memakai total `ReadonlyMap`.
6. Tidak ada klaim production GO di dokumen ini.

## 13. Non-goals

- Tidak mengimplementasikan parser, workspace, scan, atau migration.
- Tidak mengubah sale-split owner correction EM7.
- Tidak mengubah digest algorithm report `em6-legacy-canonical-json-sha256-v1` menjadi v2.
- Tidak mengubah `MAX_ARTIFACT_BYTES` global untuk artifact existing lain.
- Tidak memutuskan owner approval flow, owner gate, atau production migration timing.
- Tidak membuat fixture production atau artifact dummy production.

## 14. Consistency inventory exact

Nama/key yang harus konsisten lintas implementasi:

| Domain | Exact name/key |
|---|---|
| artifact kind | `movement_cost_owner_corrections` |
| artifact hash key | `artifactHashes.movement_cost_owner_corrections` |
| validation rules | `movement-cost-owner-corrections-validation/v1` |
| canonical artifact label | `movement-cost-owner-corrections-artifact-json/v1` |
| outcome | `owner_corrected` |
| row report artifact evidence | `ownerCorrectionEvidenceHash` |
| row report per-row proof | `reconstructionEvidenceHash` |
| column count | `ownerCorrectedCount` |
| staging status | `owner_corrected` |
| workspace table | `owner_corrections` |
| workspace movement index | `owner_corrections_movement_idx` |
| ingestion state table | `owner_correction_ingestion_state` |
| ingestion checkpoint table | `owner_correction_ingestion_checkpoints` |
| survey entrypoint | `surveyExactMoneyMovementCostOwnerCorrectionsArtifact` |
| survey result type | `ExactMoneyMovementCostOwnerCorrectionsSurveyResult` |
| validator entrypoint | `validateExactMoneyMovementCostOwnerCorrections` |
| validation result type | `ExactMoneyMovementCostOwnerCorrectionsValidationResult` |
| workspace port type | `ExactMoneyMovementCostOwnerCorrectionWorkspacePort` |
| accessor type | `ExactMoneyMovementCostOwnerCorrectionAccessor` |
| fixture helper | `createBoundedMovementCostOwnerCorrectionFixtureWorkspace` |
| fixture cap constant | `MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS` |
| ingestion batch constant | `MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE` |
| checkpoint canonical label | `movement-cost-owner-corrections-checkpoint-json/v1` |
| use-accounting failure kind | `owner_correction_use_accounting_failed` |
| use-accounting diagnostic label | `em6-owner-correction-use-accounting-diagnostic/v1` |
| exact-presence validation code | `movement_already_exact` |
| effective exact quantity derivation value | `effectiveQtyUnits` |
| quantity exact-existing state | `quantity_exact_existing` |
| quantity legacy-convertible state | `quantity_legacy_convertible` |
| quantity missing/unconvertible state | `quantity_missing_or_unconvertible` |
| ingestion operational failure state | `failed` |
| chain initial domain string | `movement-cost-owner-corrections-chain/v1 ` |

## 15. Verification lane dokumentasi ini

Lane ini documentation-only. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Evidence exact machine-summary `npm run verify` berikut adalah evidence remediation round 3 pada tree/commit `96af696f7a5471d3f7eada58406c4351d31db3ed`:

```text
verify_exit=0
ℹ tests 1941
ℹ suites 0
ℹ pass 1941
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 47684.9656
```

Catatan evidence lengkap: run verify pertama untuk remediation round 3 ini langsung exit `0` dengan summary hijau di atas; tidak ada timing-sensitive performance-smoke failure pada run tersebut, sehingga tidak ada rerun yang diperlukan. Round 4 quantity-evidence semantic amendment sengaja tidak menjalankan full `npm run verify` di lane ini karena instruksi parent: parent verification serial dilakukan setelah merge; gate lokal round 4 adalah exact file-scope inspection dan `git diff --check`. Evidence ini bukan klaim implementation-ready, bukan owner gate decision, dan bukan production GO.
