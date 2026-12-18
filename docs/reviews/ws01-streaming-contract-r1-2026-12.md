# Kontrak implementasi WS-01 streaming/count/hash/accessor untuk owner correction movement cost (r1)

Tanggal: 2026-12-15
Status: **draft kontrak untuk ratifikasi owner; bukan keputusan owner gate, bukan klaim implementation-ready, dan bukan production GO**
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

`correction_unused` tidak dilempar oleh parser awal karena pemakaian hanya diketahui setelah scan; ia dilempar oleh `assertAllUsed()` pada accessor. Semua failure lain yang terdeteksi saat validation/ingestion dilempar sebagai `ExactMoneyMovementCostOwnerCorrectionValidationError`.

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
  | 'validation_failed';

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSession {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionPosition {
  readonly state: ExactMoneyMovementCostOwnerCorrectionIngestionState;
  readonly correctionsIngested: number;
  readonly lastCommittedCorrectionSequence: number;
  readonly correctionChainHash: string | null;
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
- Sink tidak memiliki hak membuat nested transaction baru jika caller sudah berada dalam transaction; kepemilikan transaction dinyatakan di section 5.
- `markUsed()` adalah update workspace low-level dan wajib dipanggil dalam transaction batch scan yang sama dengan evidence rows/checkpoint scan. Ia tidak boleh memulai transaction tersendiri.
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
   - row harus memenuhi predicate repair candidate exact `unit_cost IS NOT NULL AND qty_scaled IS NOT NULL AND unit_cost_minor IS NULL`;
   - row already exact (`unit_cost_minor IS NOT NULL`) invalid;
   - `approvedBy` harus user aktif dengan role owner yang valid.
7. **Batch write:** setelah maksimum 512 correction terakumulasi, atau pada akhir array, sink `writeBatch()` menulis rows+checkpoint dalam satu transaction.
8. **Completion:** setelah correction terakhir, validator menghitung count/chain/hash akhir dan memanggil `completeIngestion()`. Hanya result dengan `ingestionComplete: true` yang dapat dipakai scan. Inventory archived final byte-identical dengan inventory pre-ingestion karena count memang diperoleh dari survey deterministic; bila ingestion gagal tidak ada success inventory/archive state.
9. **Failure write:** bila failure terdeteksi setelah ingestion dimulai, validator memanggil `failIngestion()` best-effort lalu melempar error. Failure sebelum workspace prepare tidak menulis workspace.

### 4.2 Duplicate detection tanpa map

Karena array wajib sorted numeric ascending oleh `movementId`, duplicate movementId akan adjacent. Validator menyimpan hanya previous `movementId` dan previous sequence. Numeric comparison wajib memakai `BigInt` atau comparator decimal-string exact; `Number` tidak boleh dipakai karena int64 dapat melebihi `Number.MAX_SAFE_INTEGER`. Ordering violation menghasilkan `correction_order_invalid`; duplicate menghasilkan `correction_duplicate_movement_id`. Tidak ada `Set`/`Map` seluruh movementId.

### 4.3 Resume/checkpoint validation

Crash setelah batch commit tetapi sebelum completion tidak boleh menyebabkan duplicate ingestion:

1. `prepareIngestion()` mengembalikan `lastCommittedCorrectionSequence` dan `correctionChainHash` committed.
2. Parser tetap membaca artifact dari awal untuk membuktikan byte canonical/hash penuh.
3. Untuk sequence yang sudah committed, validator tetap validate shape/order dan menghitung row chain, tetapi tidak mengulang insert atau semantic lookup. Pada setiap sequence yang merupakan akhir checkpoint committed, chain yang dihitung ulang wajib sama dengan checkpoint stored.
4. Untuk sequence setelah committed terakhir, semantic lookup penuh dan batch write dilanjutkan.
5. Bila stored chain/count berbeda, failure `ingestion_checkpoint_mismatch` atau `ingestion_chain_mismatch`; workspace harus diperlakukan suspect/quarantined oleh EM6 dan migration fail closed.

### 4.4 Validation failure states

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
| post-scan use accounting | `correction_unused` | migration gagal sebagai `preflight_failed` sebelum archive seal/final write; artifact tidak dikonsumsi; tidak ada conversion/cross failure digest khusus untuk condition ini |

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
  state TEXT NOT NULL CHECK (state IN ('ingesting', 'validated', 'validation_failed')),
  corrections_ingested INTEGER NOT NULL CHECK (corrections_ingested >= 0),
  last_correction_sequence INTEGER,
  correction_chain_hash TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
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

Invariant:

- Tidak adanya row singleton di `owner_correction_ingestion_state` berarti logical state `not_started`; row singleton hanya menyimpan persistent states `ingesting`, `validated`, atau `validation_failed`.
- `movement_id` unique secara fisik dan juga sudah dibuktikan sorted/no-duplicate secara streaming.
- `canonical_correction_json` adalah canonical byte/object correction persis seperti di artifact, tanpa `evidenceHash` tambahan. Field ini disimpan untuk audit/replay, bukan untuk re-materialisasi heap production.
- `correction_row_hash = sha256_hex(canonical_correction_json bytes)`.
- `chain_0` adalah state sebelum correction apa pun: `sha256_hex(bytes UTF-8 dari string exact 'movement-cost-owner-corrections-chain/v1\0')`.
- Untuk correction zero-based sequence `s >= 0`, state setelah correction itu adalah `chain_{s+1} = sha256_hex(chain_s concat correction_row_hash_s)` dengan kedua hash sebagai 64-char lowercase hex string. `correctionChainHash` yang disimpan pada checkpoint/summary adalah `chain_{correctionsIngested}`.
- `checkpoint_hash` adalah `sha256Canonical()` atas object logical berikut, tanpa timestamps volatile:

```ts
{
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

## 6. Interaction exact dengan EM6 scan, staging, report, dan digest

### 6.1 Ordering pipeline

1. Artifact reference hash dipakai sebagai pending input digest saat workspace/data-binding bootstrapping. Validator kemudian wajib membuktikan actual byte hash sama; mismatch membuat binding/workspace invalid.
2. Ingestion owner-correction selesai sebelum conversion scan dimulai.
3. Scan `movements` berjalan row-major `ORDER BY id`. Untuk row `movements.unit_cost` yang memenuhi predicate dirty WS-01, scan melakukan indexed lookup `accessor.getByMovementId(canonicalMovementId)`.
4. Bila correction ada, scan memakai correction, mengisi outcome `owner_corrected`, dan memanggil `markUsed(movementId, scanBatchSequence)` dalam transaction batch scan yang sama.
5. Bila correction tidak ada, row diproses conversion baseline; dirty unit cost tetap `rejected` dan EM6 fail closed.
6. Setelah scan selesai dan sebelum archive seal/final write, `accessor.assertAllUsed()` wajib dipanggil. `correction_unused` menggagalkan migration.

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

Ketentuan sparse exact: kedua property **harus ada** hanya ketika `conversionOutcome === 'owner_corrected'`; untuk semua outcome lain kedua key harus absent, bukan `null` dan bukan `undefined` serialized. Nilai `ownerCorrectionEvidenceHash` adalah artifact content hash, sedangkan `reconstructionEvidenceHash` adalah proof hash per-row.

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

- `conversion_status='owner_corrected'` bila salah satu field row movement menghasilkan outcome `owner_corrected`. Status ini memiliki precedence di atas `converted`/`already_exact`; `rejected` tetap mencegah staging success path.
- `unit_cost_minor` berisi `unitCostMinor` correction sebagai integer minor.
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
15. target row already exact -> `movement_already_exact`;
16. target row tidak memenuhi predicate repair candidate -> `movement_not_cost_repair_candidate`;
17. crash mid-batch -> rollback batch penuh, tidak ada partial row tanpa checkpoint;
18. crash after committed checkpoint sebelum completion -> resume skip committed rows tanpa duplicate dan chain parity;
19. tamper workspace correction row/checkpoint/state -> `ingestion_checkpoint_mismatch` atau `ingestion_chain_mismatch` dan scan tidak boleh lanjut;
20. correction validated tetapi tidak digunakan scan -> `correction_unused` sebelum seal/final write;
21. fixture helper >1024 rows -> `fixture_map_budget_exceeded`;
22. static scan/guard membuktikan production runtime tidak membuat total movement-cost `ReadonlyMap`;
23. accessor/verifier truncation/corruption mengikuti posture EM6: fail closed, bukan silent partial read;
24. sparse provenance negative: key `ownerCorrectionEvidenceHash`/`reconstructionEvidenceHash` harus absent pada outcome non-`owner_corrected` dan tidak muncul sebagai null/undefined dalam canonical bytes.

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

## 15. Verification lane dokumentasi ini

Lane ini documentation-only. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Hasil `npm run verify` untuk worktree lane dicatat pada final report/commit; bila gagal, exact failure harus disalin, bukan diringkas menjadi klaim hijau.
