# Desain implementasi WS-01: perbaikan scale-cost evidence sebagai pre-migration blocker

Tanggal: 2026-12
Status: **desain contract-level; belum implementasi — owner belum membuka freeze implementation. Dokumen ini bukan klaim implementation-ready dan bukan production GO.**
Baseline: worktree lane `x/plan-ws01-streaming-contract`, base commit integrasi `19e701389505431dac3f1c26b406c074feaa3093`; contract r1 lane commit `a9de4f806eeb1df934d062be4d64bd58b0c5e7b2` diintegrasikan oleh merge `be4f90f3fb6b5ae7b2193da10dd759ca1dcd0a7a`
Sifat dokumen: design-only. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Implementasi mengikuti dokumen ini hanya setelah owner gate di section 2 terpenuhi tertulis.
Program induk: `docs/ops/pre-migration-program-r2-2026-12.md` workstream **WS-01** (critical path pertama), gate **G1**.
Lane prompt dispatch: `lane-prompts/post-migration/11-scale-cost-evidence-r2.md`.

Amendemen r3 EM6/WS-02 coupling: interface owner-correction production-scale harus streaming/count/hash/accessor sebelum WS-02. `MAX_ARTIFACT_BYTES` 1 MiB tetap input byte budget, tetapi bukan lisensi materialisasi `ReadonlyMap` total pada path EM6 production-scale. Lihat `docs/ops/em6-streaming-redesign-2026-12.md` R3-08. Kontrak implementation-facing exact untuk amendment ini berada di `docs/reviews/ws01-streaming-contract-r1-2026-12.md`; bila terdapat perbedaan detail interface owner-correction antara dokumen itu dan dokumen ini, dokumen kontrak r1 yang menang sampai owner meratifikasi amendment berikutnya. Dokumen kontrak tersebut adalah candidate amendment, bukan keputusan owner gate.

## 0. Ringkasan untuk owner dalam bahasa sederhana

Ada bug pada cara sistem menghitung harga modal barang (cost). Komputer menghitung rata-rata modal dengan angka desimal yang tidak presisi. Kadang hasilnya tidak bisa ditulis tepat sebagai rupiah (misalnya `9973.619999999999` — lebih dari dua angka di belakang koma). Sistem lalu gagal menulis bukti exact untuk baris penjualan itu, dan penjualan berikutnya untuk barang yang sama **ditolak total** dengan error `exact inventory cost evidence unavailable`. Satu baris kotor mengunci satu barang selamanya sampai dimigrasi.

Toko memproses 800–4.000 transaksi per hari. Setiap hari menunggu memperbesar jumlah baris kotor yang harus diperbaiki. Perbaikan terdiri dari dua bagian:

1. **Pencegahan**: mulai sekarang, semua cost yang dihitung sistem ditulis dari perhitungan exact (bilangan bulat sen), bukan dari floating-point. Baris kotor baru berhenti lahir.
2. **Perbaikan data lama**: baris kotor yang sudah ada tidak boleh dikarang sembarangan. Sebuah tool menghitung ulang cost yang benar secara deterministic dengan bukti matematika per baris, owner meninjau dan menandatangani hasilnya, dan bukti tanda tangan itu dipakai migration untuk membenarkan data lewat rebuild yang sah — bukan edit database diam-diam.

Perkiraan effort implementasi: **8–13 engineer-days** (sesuai program R2), belum termasuk review owner.

## 1. Evidence root cause di HEAD (`3b30058`)

### 1.1 Evidence produksi-scale

Dari `docs/reviews/scale-capacity-2026-12.md` dan `ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json`:

| fixture | item | movement | `unit_cost` REAL | `unit_cost_minor` | akibat |
|---|---:|---:|---|---|---|
| 100k sales | 6678 | 173899 | `9973.619999999999` | NULL | sale exact berikutnya throw `exact inventory cost evidence unavailable` |
| 500k sales | 8040 | 739977 | `9069.199999999999` | NULL | sama |

Kedua row memiliki `qty_scaled=-1000000` terisi, jadi quantity evidence ada; yang hilang hanya cost evidence. HTTP route mensanitasi error domain ini menjadi `400 {"error":"invalid request","code":"validation"}` — kasir diberi sinyal seolah inputnya salah, padahal state internal dirty.

### 1.2 Rantai mekanisme bug (referensi exact di `3b30058`)

1. `src/posting.ts:438-458` — `averageCostEvidence` menghitung compatibility cost lewat SQL floating aggregate `SUM(qty * unit_cost) / SUM(qty)`. Komentar di `src/posting.ts:431-437` sendiri menyatakan legacy REAL bukan authority, tetapi field `cost` tetap dipakai untuk write.
2. `src/posting.ts:762-784` — exact sale path menghitung `exactCost` untuk floor check, tetapi pada mode non-retired (line ±769) tetap memakai `averageCost(db, input.itemId)` dan **tidak** mengisi `exactCostMinorUnits`; hanya mode retired yang mengisi exact cost.
3. `src/posting.ts:275-282` — `exactMoneyUnitsOrNull` menelan conversion failure dan mengembalikan `null`.
4. `src/posting.ts:289-339` — `insertMovement` fallback `exactMoneyUnitsOrNull(movement.unitCost)`. Decimal conversion menolak scale melebihi money scale 2; floating/repeating average seperti `9973.619999999999` atau `10217.533714285713` bukan decimal money scale 2. Akibatnya insert pertama berhasil dengan `unit_cost` REAL non-null tetapi `unit_cost_minor NULL` — **tanpa error sama sekali**.
5. `src/posting.ts:467-474` — preflight `exactAverageCost` menghitung row `unit_cost IS NOT NULL AND (qty_scaled IS NULL OR unit_cost_minor IS NULL)`; satu row dirty cukup untuk throw `exact inventory cost evidence unavailable`. Self-poisoning: setiap sale exact yang "berhasil" dapat menambah row costed baru, tetapi satu row dirty membuat item tidak bisa dijual lewat exact path.
6. Pattern yang sama pada system-derived cost lain: transfer (`src/posting.ts:799-813` — exact cost hanya mode retired), negative adjust (`src/posting.ts:847-854` — hanya retired), reversal (`src/posting.ts:927-971` — non-retired menyalin `unit_cost` REAL movement sumber, menyebarkan artifact).

### 1.3 Reproduksi deterministic minimal

Sequence untuk satu item:

- purchase qty `12`, unit cost `11552.59`
- purchase qty `8`, unit cost `18094.80`
- purchase qty `15`, unit cost `4948.28`

Exact weighted moving average rational: `(12×1155259 + 8×1809480 + 15×494828) / 35` minor-per-unit = `10217.533714285714…`. Rounding half-up ke minor: **1021753** (`10217.53`). Floating SQL aggregate di HEAD menghasilkan `10217.533714285713` — tidak representable tepat pada scale 2 — sehingga sale exact pertama ditulis `unit_cost_minor=NULL` dan sale exact kedua throw evidence-unavailable.

## 2. Owner gate — precondition keras sebelum implementasi

Implementasi **tidak boleh dimulai** sebelum semua benar:

1. Database produksi masih pada base schema dual-write (`user_version` 25). Jika `user_version` sudah `905` dan `exact_money_em10_retirement_state.status='retired'`, STOP — kolom legacy/provenance sudah dibuang, desain ini tidak berlaku retroaktif.
2. Jika EM-6/EM-7 production sudah pernah dijalankan tetapi EM-10 belum selesai, STOP dan eskalasi incident-response: artifacts migration hash-locked/single-use; lane ini tidak boleh mengubah conversion semantics di tengah rantai evidence yang sudah di-seal.
3. Owner menyetujui tertulis tiga hal: (a) freeze implementation dibuka sempit khusus P0 ini; (b) policy **unified system-derived moving-average cost memakai exact integer authority di semua mode transisional**; (c) seluruh rehearsal/runbook exact-money wajib diulang karena migration semantics berubah.
4. Lane ini serial sendiri; tidak paralel-write dengan lane migration/input-validation/concurrency/post-migration 01–17 manapun.

## 3. Keputusan desain (ringkasan, semua butir owner-approval)

- **D1.** Cost system-derived (moving average) bukan input caller; ia wajib diturunkan dari exact integer/rational authority **di semua mode** (legacy-only, transitional dual-write, maupun retired). Compatibility REAL hanyalah proyeksi canonical exact minor, bukan sumber kebenaran.
- **D2.** Tidak ada silent `unit_cost_minor NULL` untuk row costed baru. `insertMovement` throw defense-in-depth bila conversion gagal.
- **D3.** Caller-supplied input cost (purchase/positive adjust) dengan scale >2 ditolak sebagai caller validation error eksplisit **sebelum** insert; tidak boleh lagi lahir row legacy yang tidak migratable.
- **D4.** Row dirty historis tidak diperbaiki dengan direct `UPDATE movements` dan bukan dengan trigger-suspend, melainkan melalui owner-correction artifact bertipe `movement_cost_owner_corrections` — slice **EM-6** — yang deterministic, audited, hash-locked, dan dikonsumsi migration rebuild.
- **D5.** Eligibility automatic reconstruction dibatasi pada movement yang cost-nya system-derived. Input-cost facts (purchase, positive adjust) yang invalid menjadi `manual_owner_required`; downstream chain menjadi `blocked_by_manual_input_cost`. Tool tidak boleh mengarang input facts.
- **D6.** Error evidence-internal tidak boleh tampil sebagai HTTP 400 validation caller; ia server-side integrity/migration-state error dengan safe message.
- **D7.** Tidak ada runtime schema change: tidak ada tabel/kolom runtime baru, tidak ada schema version bump. Perubahan evidence-side saja: outcome `owner_corrected`, pengisian `owner_corrected_count` (DDL sudah ada), `conversion_status` staging, artifact kind baru.
- **D8.** Provenance correction tidak disimpan di kolom runtime movements, melainkan di immutable migration reports/staging rows/artifact hash, konsisten dengan posture evidence existing.
- **D9.** WS-02 EM6 streaming mengambil golden vector/digest baseline **pasca-WS-01**; row report shape/counts pasca-WS-01 adalah bagian kontrak byte-exact.

## 4. Desain runtime prevention (write path)

### 4.1 Helper baru (internal `src/posting.ts`)

```ts
function derivedExactMovementCost(db: DatabaseSync, itemId: number, label: string):
  { costMinorUnits: bigint; legacyCost: number }
```

Semantik wajib:

1. `costMinorUnits = exactAverageCostMinorUnits(db, itemId)` (helper existing `src/posting.ts:529-531` = `roundHalfUpToMinorUnits(exactAverageCost(db, itemId), 0)`).
2. `legacyCost = exactMinorAsLegacyNumber(costMinorUnits, label)` — helper local existing `src/posting.ts:533-537` yang sudah memvalidasi int64/safe-adapter range. Dilarang menulis hasil floating aggregate sebagai compatibility cost baru.
3. Preflight `exactAverageCost` tetap fail-closed bila row dirty historis ditemukan — ini sengaja: runtime hotfix tidak boleh menebak data lama.

Catatan koreksi terhadap lane prompt lama: helper exact berada di `src/lib/exact-number.ts` (`parseExactDecimal`, `roundHalfUpToMinorUnits`, …) dan `src/lib/exact-values.ts` (`moneyMinorFromExactDecimal`, `multiplyMoneyMinorByQuantity`, …). **`src/lib/exact-money.ts` tidak ada**; scope file r2 mengoreksi ini. `exactMinorAsLegacyNumber` adalah helper local posting.ts, bukan export lib.

### 4.2 `postSale` (`src/posting.ts` sekitar 750-790)

- Exact input path: setelah `exactCost = exactAverageCost(db, input.itemId)` dan floor check existing, pada **semua mode** (bukan hanya retired) isi `exactCostMinorUnits = roundHalfUpToMinorUnits(exactCost, 0)` dan `cost = exactMinorAsLegacyNumber(exactCostMinorUnits, 'exact sale cost')`. Hapus cabang non-retired yang memakai `averageCost(db, input.itemId)` untuk system-derived cost.
- Legacy-only input path (`exactValues === undefined`): unified policy D1 — cost juga diturunkan exact. Implementasinya: `const derived = derivedExactMovementCost(db, input.itemId, 'legacy sale cost'); cost = derived.legacyCost;` dan pasangkan juga `unitCostMinorUnits: derived.costMinorUnits` pada insert selama schema masih transitional (kolom ada). Floor check legacy existing yang membandingkan `effectivePriceExact` dengan `legacyCost.exactCost` diganti memakai exact ratio yang sama dari `exactAverageCost` — satu authority, bukan dua.
- Klausal spread insert `...(exactCostMinorUnits === undefined ? {} : { unitCostMinorUnits: exactCostMinorUnits })` berubah: untuk sale costed, `unitCostMinorUnits` selalu terisi. Sale hanya boleh unvalued bila domain memang mengizinkan unvalued (lihat predicate readiness di section 11.4 — default: sale selalu costed).

### 4.3 `postTransfer` (`src/posting.ts:791-820`)

- Ganti pola `retired ? exactAverageCostMinorUnits : null` (lines ±796-813): transfer **selalu** memakai `derivedExactMovementCost`; kedua rows out/in menulis `unitCostMinorUnits` yang sama persis dan compatibility `unitCost` adalah proyeksi yang sama. Invarian pair-cost-identik ini juga menjadi predicate readiness EM-9/EM-10 (section 11.4).
- Journal transfer (`postTransferInventoryJournal`) tetap menerima `unitCost` legacy projection yang sama; tidak ada authority kedua.

### 4.4 `postAdjust` negative branch (`src/posting.ts:847-854`)

- Negative adjust selalu memakai `derivedExactMovementCost`, bukan hanya mode retired. Positive adjust tetap caller-provided cost dengan validasi input baru (section 5.2).

### 4.5 `postReversal` (`src/posting.ts:927-971`)

- Mode non-retired: selain membaca kolom legacy, reversal wajib membaca `qty_scaled/unit_cost_minor/unit_price_minor/discount_percent_scaled` movement sumber (SELECT diperluas, bukan schema change).
- Jika movement sumber memiliki exact cost canonical (`unit_cost_minor` non-null): reversal memakai exact itu — `unitCostMinorUnits` diisi dan `unitCost` legacy adalah proyeksi `exactMinorAsLegacyNumber`, bukan copy REAL dirty.
- Jika movement sumber costed tetapi exact cost hilang (`unit_cost` non-null, `unit_cost_minor` null): reversal **fail-closed** dengan error evidence-internal (`exact inventory cost evidence unavailable`), tidak boleh membuat row baru yang tampak valid. Reversal dari movement memang unvalued (`unit_cost` null) tetap unvalued — semantics domain dipertahankan.

### 4.6 Yang eksplisit tidak berubah

Semantics quantity scale, sign, location, stock override, idempotency, opname overlap, journal posting shape, audit writes, dan floor-check policy di luar cost authority. `unit_price` dan `discount_percent` bukan subject lane ini.

## 5. Write-side invariant dan input boundary

### 5.1 Invariant `insertMovement` no-silent-null (defense-in-depth)

Di `insertMovement` (`src/posting.ts:289-339`), untuk setiap mode schema yang memiliki exact cost channel (transitional maupun authority-active):

```
if movement.unitCost != null && unitCostMinorUnits == null (setelah semua fallback):
    throw new Error('exact movement cost evidence cannot be represented')
```

Konsekuensi eksplisit:

- Error ini indikasi bug internal/boundary terlewat — ia server-side error, bukan caller validation. Invariant bukan primary fix; primary fix adalah derivation exact di section 4 sehingga conversion tidak pernah gagal untuk cost system-derived.
- Tidak boleh di-bypass dengan sengaja menghilangkan `unitCost`; unvalued movement semantics existing tetap dihormati (unvalued berarti `unitCost` null sejak caller, bukan conversion failure).
- Tidak berlaku untuk `unit_price`/`discount_percent` — cost evidence saja dalam lane ini.

### 5.2 Validasi caller input cost (purchase/positive adjust)

Di `postPurchase` dan `postAdjust` positive branch, sebelum `insertMovement`:

- Jika exact input contract dipakai (`exactInput.unitCostMinor`): conflict check existing (`legacy and exact … inputs conflict`) tetap berlaku; tidak ada perubahan.
- Jika hanya legacy REAL `unitCost` yang dikirim: validasi `parseExactDecimal(unitCost)` memiliki scale ≤ 2 setelah normalisasi shortest-round-trip. Input seperti `11552.591` atau binary artifact `11552.590000000001` yang tidak round-trip tepat ke scale 2 **ditolak** sebagai caller validation error (HTTP 400 normal) dengan pesan jelas bahwa unit cost harus maksimal dua digit minor, atau caller harus memakai exact input contract.
- Implementasi validasi memakai shortest-round-trip evidence (`decimalFromLegacyReal` style di `src/db/exact-money-conversion.ts:181`), bukan `String(value)` mentah, supaya `11552.59` yang tersimpan sebagai float terdekat tetap valid.

## 6. Klasifikasi error HTTP (`src/server/http.ts`)

- Error domain `exact inventory cost evidence unavailable`, `exact movement cost evidence cannot be represented`, `exact movement quantity evidence unavailable`, dan conflict evidence internal sejenis harus dipetakan ke server-side integrity/migration-state error (HTTP 500 atau status integrity existing yang paling sesuai) dengan **safe message tetap**, misalnya `inventory cost evidence is being repaired; contact owner` — bukan 400 `validation/invalid request`.
- Tidak boleh expose SQL, path artifact, isi row, atau hash mentah ke client cashier.
- Observability internal (log/audit server-side) boleh memuat detail penuh untuk owner.
- Regression test wajib membuktikan cashier tidak lagi diberi sinyal inputnya salah ketika dirty state internal yang gagal.

## 7. Owner-correction artifact: `movement_cost_owner_corrections`

### 7.1 Posisi slice dan alasan

Conversion rejection floating artifact terjadi di **EM-6** (scan/staging conversion); menunggu EM-7 berarti EM-6 sudah fail-closed. Karena itu artifact ini adalah slice artifact EM-6, berdampingan dengan `sale_split_owner_corrections` tetapi kind berbeda. Sale split corrections tetap EM-7 karena ambiguity split semantic bukan conversion rejection — tidak berubah.

### 7.2 Kontrak envelope (persis mengikuti posture artifact existing)

Envelope top-level wajib, divalidasi oleh `artifact()` yang sama (`src/db/exact-money-precondition-artifacts.ts:145-172`):

```jsonc
{
  "formatVersion": 1,
  "artifactKind": "movement_cost_owner_corrections",
  "installationId": "…",        // persis installation migration yang dieksekusi
  "schemaVersion": 25,           // evidence/migrate EM-6 dimulai dari schema 25 menuju 901
  "appVersion": "…",             // persis app version binding EM-6
  "backupId": "…",               // backup verified dalam window yang sama
  "executionWindow": {},         // sama persis dengan window EM-6 (sameWindow check)
  "createdAt": "ISO-8601",       // setelah restore drill, tidak masa depan, di dalam window
  "validationRulesVersion": "movement-cost-owner-corrections-validation/v1",
  "body": {
    "decidedAt": "ISO-8601",     // di dalam execution window
    "ownerDecisionRef": "non-empty-string",
    "corrections": [ /* non-empty array */ ]
  }
}
```

Setiap correction row:

```jsonc
{
  "movementId": "173899",        // canonical positive integer string
  "itemId": "6678",              // canonical positive integer string
  "unitCostMinor": "997362",     // canonical non-negative integer string (sen)
  "reconstructionMethod": "moving_average_replay",   // satu-satunya nilai valid v1
  "reconstructionEvidenceHash": "64-char lowercase sha256 hex",
  "reason": "non-empty string",
  "approvedBy": "owner-user-id"  // owner aktif di database migration
}
```

Amendemen kontrak r1: untuk v1 byte file artifact wajib canonical UTF-8 tanpa BOM/trailing newline, object keys canonical sorted, unknown fields dilarang, dan `body.corrections` diurutkan ascending secara numerik berdasarkan `movementId`. Label contract canonical artifact adalah `movement-cost-owner-corrections-artifact-json/v1`. Detail byte/number/string escaping exact mengikuti `docs/reviews/ws01-streaming-contract-r1-2026-12.md` section 2.3.

### 7.3 Aturan validasi (semua failure = migration gagal, bukan warning)

1. Semua binding envelope existing: absolute path, byte hash cocok dengan reference, size ≤ `MAX_ARTIFACT_BYTES` (1 MiB), installation/schema/app/backup/window binding, `createdAt` setelah restore drill dan tidak masa depan.
2. Artifact v1 wajib canonical bytes dan `validationRulesVersion='movement-cost-owner-corrections-validation/v1'`; unknown format/version/kind/fields fail closed.
3. `movementId` unik dalam artifact; canonical positive integer string int64 (tanpa leading zero, tanpa `+`). Karena ordering v1 numeric ascending, duplicate terdeteksi streaming tanpa `Set`/`Map` total.
4. Row movement dengan id itu **ada**; `item_id` row sama dengan `itemId` artifact.
5. Raw predicate dirty legacy hanya discovery filter, **bukan** eligibility rule. Physical exact-presence guard mempunyai precedence tertinggi pada owner-correction path: setelah target movement ditemukan dan `item_id` cocok, setiap row dengan `unit_cost_minor IS NOT NULL` terminal invalid sebagai `movement_already_exact`, walaupun legacy `unit_cost` dirty/overscale/conflict membuat baseline conversion `rejected`. Owner correction tidak boleh menimpa exact-existing evidence. Hanya row null-exact (`unit_cost_minor IS NULL`; istilah ini tidak menyiratkan apa pun tentang `qty_scaled`) yang dievaluasi baseline deterministic conversion/classification: artifact hanya boleh menarget row null-exact yang baseline cost-nya `rejected`, quantity usable predicate true, dan berada dalam kelas `scale_or_conflict_repair_candidate`. Row null-exact yang baseline-nya ordinary `converted` atau `null_preserved` tidak boleh dikoreksi. Ordinary conversion selalu tetap `converted`, tidak pernah `owner_corrected`.
6. Business eligibility v1 untuk `reconstructionMethod='moving_average_replay'`: cost harus system-derived dan sign/shape dinilai memakai **effective exact quantity** (`effectiveQtyUnits`), bukan presence `qty_scaled` mentah. `effectiveQtyUnits` adalah physical `qty_scaled` bila existing valid, atau exact units hasil deterministic baseline conversion legacy `movements.qty` bila `qty_scaled IS NULL`; quantity yang missing/unconvertible atau baseline quantity `rejected` membuat row ineligible/outside-lane. Eligible: `sale` outbound negative, negative `adjust` (`effectiveQtyUnits < 0`), transfer out/in dengan pair cost sama, dan `reversal` yang mereversal movement system-derived eligible. Tidak eligible/manual-owner-required: `purchase`, positive `adjust` (`effectiveQtyUnits > 0`), `bundle_out` pada v1 karena transformation cost berada di luar moving-average replay murni, reversal dari manual-input-cost row, row tanpa `reversal_of` valid untuk type reversal, row dengan missing/unconvertible/conflicted quantity evidence, dan row downstream `blocked_by_manual_input_cost`. Cost pada purchase/positive adjust adalah input fact caller; automatic replay tidak boleh mengarangnya.
7. Correction untuk movement unknown, duplicate, wrong item, negative/out-of-range/noncanonical minor, hash malformed, proof invalid, baseline ordinary-convertible/already-exact/null-preserved, type/sign/manual-input ineligible, atau row yang tidak memenuhi deterministic repair-candidate classification → migration gagal. Row dirty/rejected yang tidak memiliki correction bukan validation failure artifact; ia tetap conversion rejection `rejected` dan EM-6 fail closed.
8. `approvedBy` owner aktif (`assertActiveOwner` posture existing, seperti maintenance window attestation di `src/db/exact-money-precondition-artifacts.ts:227`).
9. `decidedAt` di dalam execution window.
10. Semua correction dalam artifact wajib terpakai oleh scan; unused correction = migration gagal sebagai `owner_correction_use_accounting_failed` sebelum staging/archive/final write menurut amendemen EM6 additive. Artifact yang tidak dibutuhkan scan sama sekali tidak boleh dilampirkan.

Machine failure codes exact, stage validation vs ingestion vs post-scan, dan effect terminal/quarantine untuk setiap failure mengikuti `docs/reviews/ws01-streaming-contract-r1-2026-12.md` section 3.1 dan 4.5.

### 7.4 Provenance hash integration

- Kind `'movement_cost_owner_corrections'` ditambahkan ke union `Kind` di `src/db/exact-money-precondition-artifacts.ts:23`.
- Interface implementation-facing exact berada di `docs/reviews/ws01-streaming-contract-r1-2026-12.md` section 3. Nama kontrak utama yang harus konsisten adalah `validateExactMoneyMovementCostOwnerCorrections`, `ExactMoneyMovementCostOwnerCorrectionsValidationResult`, `ExactMoneyMovementCostOwnerCorrectionWorkspacePort`, `ExactMoneyMovementCostOwnerCorrectionIngestionSink`, dan `ExactMoneyMovementCostOwnerCorrectionAccessor`.
- Production contract memakai dua pass bounded-memory: `surveyExactMoneyMovementCostOwnerCorrectionsArtifact` membuktikan byte/hash/shape/count/chain sebelum inventory/data-binding/workspace dibentuk, lalu `validateExactMoneyMovementCostOwnerCorrections` reparse streaming untuk semantic validation+ingestion. Ini menutup circular dependency karena workspace WS-02 ber-key data binding sedangkan inventory memuat correction count.
- Validation/ingestion mem-parse satu correction pada satu waktu dan menulis batch maksimum `MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE` (`512`) melalui sink workspace. Result membawa `artifactContentHash`, `artifactByteCount`, `correctionCount`, `correctionChainHash`, `validationRulesVersion`, `canonicalizationAlgorithm`, `lookupContract`, dan `accessor`; tidak ada production total `ReadonlyMap` pada `ValidatedExactMoneyExecutionArtifacts`.
- Setiap correction value object membawa `evidenceHash = artifactContentHash` (pola sama seperti `evidenceHash` sale split di line 265-267). Nilai inilah yang menjadi `ownerCorrectionEvidenceHash` pada row evidence; `reconstructionEvidenceHash` tetap proof hash per row.
- Compatibility materialization hanya melalui `createBoundedMovementCostOwnerCorrectionFixtureWorkspace`, hard cap `MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS` (`1024`) dan hanya untuk fixture/test kecil. Helper itu tidak boleh dipakai production runtime atau scale harness WS-02.
- `artifactHashes.movement_cost_owner_corrections = artifactContentHash` masuk ke canonical object `preconditionEvidenceHash` (pola line 269/272-277), sehingga evidence hash EM-6 berubah **secara eksplisit** ketika correction berubah. Key absent bila artifact tidak ada; jangan serialize null.
- Workspace logical schema/checkpoint exact (`owner_corrections`, `owner_correction_ingestion_state`, `owner_correction_ingestion_checkpoints`, dan index `owner_corrections_movement_idx`) ditetapkan di kontrak r1 section 5. Batch rows+checkpoint+state wajib atomic; resume membaca artifact dari awal untuk hash/canonical proof tetapi tidak mengulang insert committed rows.
- Dilarang membuat contoh artifact ber-placeholder di repo; generator tool (section 8) mengisi seluruh nilai aktual dari backup/window/installation berjalan.

## 8. Deterministic moving-average replay repair tool

### 8.1 Tool dan mode

Script ops (misalnya `scripts/plan-movement-cost-owner-corrections.ts` — lokasi final mengikuti konvensi repo) dengan empat mode: `scan`, `plan`, `verify`, `seal`. Tool **tidak pernah** menulis ke database produksi/copy; output-nya file draft/plan/artifact saja. Direct `UPDATE movements` dilarang dalam bentuk apa pun.

### 8.2 `scan` — klasifikasi row

Scan pada production-copy memakai raw predicate berikut hanya sebagai discovery filter heuristic superset:

```sql
SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id
FROM movements
WHERE unit_cost_minor IS NOT NULL
   OR unit_cost IS NOT NULL
ORDER BY id
```

Filter sengaja memasukkan semua row exact-existing (`unit_cost_minor IS NOT NULL`) dan semua row dengan legacy cost evidence (`unit_cost IS NOT NULL`) tanpa memakai `qty_scaled IS NOT NULL` sebagai proxy. Ini superset nyata untuk cost repair: row historis normal pre-migration dapat memiliki `qty_scaled IS NULL` sambil legacy `movements.qty` convertible exact. Filter ini **bukan** eligibility proof. Setiap row yang ditemukan pertama-tama melewati physical exact-presence guard untuk cost; hanya row null-exact kemudian dievaluasi dengan deterministic conversion semantics yang sama dengan EM-6 sebelum diklasifikasikan. Row ordinary-convertible harus dikeluarkan dari kandidat correction. `null-exact` dalam section ini berarti `unit_cost_minor IS NULL` dan tidak menyiratkan apa pun tentang `qty_scaled`.

Quantity evidence state deterministic:

| state | kriteria exact | consequence |
|---|---|---|
| `quantity_exact_existing` | physical `qty_scaled IS NOT NULL`, dibaca bigint typed, int64, dan nonzero | `effectiveQtyUnits` = physical `qty_scaled`; full baseline quantity tetap harus clean (`already_exact`) agar repair-eligible |
| `quantity_legacy_convertible` | `qty_scaled IS NULL` dan deterministic baseline conversion legacy `movements.qty` menghasilkan outcome `converted` | keadaan normal pre-migration; `effectiveQtyUnits` = exact units hasil conversion, bukan missing evidence |
| `quantity_missing_or_unconvertible` | tidak ada effective exact quantity: legacy qty missing/unreadable/unsupported/overscale/int64 overflow, atau exact qty malformed/zero/out-of-range | outside-lane untuk owner-cost repair; row ineligible dan tool melaporkan quantity evidence failure |

Derivation deterministic: physical `qty_scaled` valid nonzero/int64 menjadi `effectiveQtyUnits` untuk state `quantity_exact_existing`; bila `qty_scaled IS NULL`, exact units hasil baseline conversion legacy `movements.qty` menjadi `effectiveQtyUnits` untuk state `quantity_legacy_convertible`; selain itu tidak ada effective exact quantity. **Quantity usable** true hanya untuk `quantity_exact_existing` dengan full baseline outcome `already_exact`, atau `quantity_legacy_convertible`. Bila `quantity_exact_existing` ada tetapi full baseline quantity `rejected` karena legacy dirty/conflict, sign memang masih dapat dibaca dari physical exact value, tetapi row tetap tidak repair-eligible karena quantity migration sendiri fail closed. Klasifikasi cost per row:

| kelas | kriteria | tindak lanjut |
|---|---|---|
| `exact_existing_evidence_present` | physical `unit_cost_minor IS NOT NULL`, termasuk bila legacy dirty/overscale/conflict membuat baseline conversion `rejected` | **bukan** owner correction dan tidak boleh ditulis ulang; artifact yang menarget row ini invalid `movement_already_exact`; baseline rejection apa pun pada row ini tetap fail closed dan tidak membuka correction path |
| `migration_convertible` | null-exact row dengan shortest-round-trip legacy cost representable tepat pada money scale 2 dan tidak conflict | **bukan** owner correction; EM-6 ordinary conversion mengisinya |
| `scale_or_conflict_repair_candidate` | null-exact row dengan conversion legacy gagal/conflict (floating artifact seperti P0) | kandidat owner-correction bila eligible |
| `manual_owner_required` | input-cost fact invalid: movement bertipe `purchase` atau positive `adjust` (`effectiveQtyUnits > 0`; cost adalah input caller, bukan turunan sistem) — merekonstruksinya berarti mengarang fakta finansial | owner harus memutuskan manual di luar tool automatic |
| `blocked_by_manual_input_cost` | row downstream dalam chain replay item yang sama yang kandidatnya bergantung pada state yang dipengaruhi row `manual_owner_required` | tidak eligible sampai input fact diputuskan owner |

Eligibility automatic reconstruction hanya untuk movement yang cost-nya system-derived, baseline cost conversion-nya memang `rejected`/repair-candidate, dan quantity gate usable menurut tiga state di atas: `sale` outbound negative, negative `adjust`, `transfer` (out/in), dan `reversal` yang mereversal movement system-derived eligible. Sign dinilai dari `effectiveQtyUnits`, sehingga row `qty_scaled IS NULL` dengan legacy `qty` convertible tetap dapat dinilai. `purchase`, positive `adjust`, `bundle_out` pada v1, reversal dari manual-input row, downstream blocked manual input, row ordinary-convertible, dan row dengan quantity missing/unconvertible/conflicted tidak eligible. Pada praktik fixture/production cost input purchase biasanya scale-2 bersih; rows dirty diharapkan hampir semuanya derived, tetapi tool wajib membuktikan itu per row, bukan mengasumsikannya.

### 8.3 `plan` — deterministic replay

Untuk setiap kandidat eligible, replay per `item_id` dalam `ORDER BY id` atas **semua** rows costed item itu (bukan hanya purchase positif — ini moving-average inventory valuation, bukan rata-rata pembelian):

```
state := (costedQtyUnits := 0n, costSumMinorScaled := 0n)
for each row in ORDER BY id:
    qtyUnits := effectiveQtyUnits(row)  // signed bigint exact: physical qty_scaled bila ada,
                                        // atau exact units hasil baseline conversion legacy qty bila null;
                                        // quantity missing/unconvertible/conflicted menghentikan automatic chain item ini
    if row is costed:
        if row is repair target:
            kandidat := roundHalfUpToMinorUnits({ numerator: costSumMinorScaled,
                          denominator: costedQtyUnits }, 0)   // state SEBELUM row ini
            validate kandidat (int64 range, non-negative, costedQtyUnits > 0)
            effectiveUnitCostMinor := kandidat
        else if row has canonical exact cost:
            effectiveUnitCostMinor := row.unit_cost_minor
        else if row is migration_convertible ordinary:
            effectiveUnitCostMinor := konversi exact shortest-round-trip legacy (terbukti equivalent)
        else: // manual input invalid
            mark downstream rows blocked_by_manual_input_cost; stop automatic chain untuk item ini
        costedQtyUnits += qtyUnits
        costSumMinorScaled += qtyUnits * effectiveUnitCostMinor
```

Aturan wajib:

- Reversal berpartisipasi dengan cost sumbernya (exact canonical bila ada; kandidat replay bila sumbernya juga target; blocked bila sumbernya manual-invalid).
- Transfer out/in pair (`ref_id`/`item_id` sama) wajib berbiaya sama; bila replay menghasilkan berbeda, row menjadi `manual_owner_required` dan dilaporkan — artifact generator tidak boleh menghasilkan pair yang divergen.
- Candidate validation: int64/sqlite bounds, non-negative, quantity costed positif, dan tidak ada unvalued stock yang mengambil alih (semantics `cost unknown: unvalued stock exists` dihormati). Semua quantity arithmetic memakai `effectiveQtyUnits` bigint exact; tidak ada `Number` atau float pada path quantity.
- **Proof object canonical per row** memuat: `movementId`, `itemId`, daftar ordered input movement ids+row evidence hashes yang membentuk state, `numerator`/`denominator` exact (decimal string canonical), rounded `unitCostMinor` output, dan correlation evidence akunting bila tersedia. `reconstructionEvidenceHash` = `sha256Canonical(proofObject)`.
- **Corroboration journal**: untuk sale/adjustment/purchase lines, `accounting_journal_lines.source_line_id` menyimpan movement id (`src/accounting/posting-rules.ts:160-164,239-250,313-317`). Journal cost amount wajib konsisten dengan `multiplyMoneyMinorByQuantity(unitCostMinor, abs(qtyExact), 'half-up')`; inkonsistensi → row turun kelas menjadi `manual_owner_required`. Untuk transfer, korespondensi lewat idempotency/ref/transferReference; tidak unik → manual required.
- Determinism proof: dua run `plan` pada snapshot byte-identical menghasilkan artifact draft hash sama. Circular dependency candidate→state diatur oleh ordering `ORDER BY id` yang deterministic; proof object per row membuat sirkularitas auditable.

### 8.4 Workflow dua fase (binding window)

1. **Pra-window** (`scan`/`plan` pada production copy): menghasilkan draft correction payload berisi corrections + proof hash per row + ringkasan manual-required + hash plan deterministic, untuk owner review. Draft ini **belum** artifact valid — belum backup/window-bound.
2. **Di dalam EM-6 evidence window** setelah writer stop, backup verified, restore drill pass: `verify` dijalankan ulang terhadap live/database snapshot yang sama dengan semantic snapshot. Jika plan hash atau row set berubah → **migration abort** (penyebab paling mungkin: write baru masih masuk atau scan pra-window basi). Jika identik → `seal` mengisi envelope installation/schema/app/backup/window final dan menulis `movement_cost_owner_corrections.json` ke artifact root EM-6. Artifact hanya sah setelah owner review dan signature/approval flow existing dipenuhi.

## 9. Schema/evidence changes (tepat dan minimal)

### 9.1 Tidak ada runtime schema change

Tidak ada tabel baru runtime, tidak ada kolom baru runtime, tidak ada bump `user_version` untuk lane ini. Movements tidak memiliki kolom provenance seperti `sale_documents.split_provenance`, dan lane ini **tidak** menambahkannya — provenance correction tetap di immutable migration reports/staging/artifact hash.

### 9.2 Evidence-side changes

| lokasi | perubahan | catatan |
|---|---|---|
| `src/db/exact-money-conversion.ts:54` | `CleansingOutcome` ditambah `'owner_corrected'` | type-level saja; semantics scan di EM-6 |
| `ExactMoneyCleansingRowReport` | row report outcome `owner_corrected` wajib membawa `ownerCorrectionEvidenceHash` (byte hash artifact) dan `reconstructionEvidenceHash` (per-row proof) | reviewer tidak perlu menebak mapping dari artifact eksternal |
| `ExactMoneyCleansingColumnReport` | tambah field `ownerCorrectedCount` | |
| `exact_money_migration_column_reports` | kolom `owner_corrected_count` (DDL **sudah ada** di `src/db/exact-money-em6-migration.ts` ±line 116, indikasi channel ini memang direncanakan) akhirnya **diisi** oleh insert reporting | bukan DDL change — utilization |
| `exact_money_em6_movement_staging` | `conversion_status='owner_corrected'` untuk rows ter-correct; `unit_cost_minor` dari correction; `source_row_hash` tetap hash row sumber apa adanya; `exact_row_hash` dibangun dari exact output corrected | `conversion_status` TEXT tanpa enum constraint — tidak ada DDL change |
| `src/db/exact-money-precondition-artifacts.ts` | kind union + streaming/count/hash/accessor validator + artifactHashes wiring; compatibility materialization hanya lewat `createBoundedMovementCostOwnerCorrectionFixtureWorkspace` dengan cap 1024 rows untuk small-fixture/test | artifact type extension backward-compatible untuk small fixtures, production WS-02 memakai `ExactMoneyMovementCostOwnerCorrectionAccessor` |

## 10. Integrasi EM-6 (scan/staging/report)

1. Input artifact EM-6 diperluas optional `movementCostOwnerCorrections: ExactMoneyArtifactReference`.
2. Precondition validation EM-6 memvalidasi artifact (section 7.3) melalui streaming validator. Result yang dipakai scan adalah `ExactMoneyMovementCostOwnerCorrectionsValidationResult`; hash masuk `preconditionEvidenceHash` sebagai `artifactHashes.movement_cost_owner_corrections` (section 7.4). Tidak ada scan production yang membaca total map.
3. Ingestion owner-correction selesai sebelum conversion scan. Scan `movements.unit_cost` wajib menjalankan **physical exact-presence guard dulu**, lalu baseline deterministic conversion/classification. Row dengan physical `unit_cost_minor IS NOT NULL` tidak pernah lookup owner-correction dan tidak pernah ditulis ulang oleh correction, walaupun baseline conversion `rejected` karena legacy dirty/overscale/conflict. Artifact yang menarget row seperti itu sudah invalid `movement_already_exact` saat validation. Untuk null-exact row, scan juga menilai baseline `movements.qty` dan effective exact quantity; `qty_scaled IS NULL` dengan legacy `qty` convertible adalah input normal yang memakai exact units conversion. Lookup owner-correction hanya dilakukan untuk null-exact row bila baseline cost outcome adalah `rejected`, quantity baseline usable, dan row lolos deterministic repair-candidate/business eligibility classification; lookup tidak boleh menimpa ordinary conversion:
   - exact-existing → no correction lookup/writeback. Bila baseline `already_exact`, outcome baseline dipakai; bila baseline `rejected` karena dual-evidence dirty/conflict, outcome tetap `rejected` dan migration fail closed tanpa owner-override.
   - null-exact baseline `converted`/`null_preserved` → outcome baseline itu sendiri; correction lookup tidak dipanggil dan artifact apa pun yang mencakup row itu sudah invalid saat validation. Ordinary conversion tetap `converted`, tidak pernah `owner_corrected`.
   - null-exact baseline cost `rejected` + quantity usable + repair-candidate eligible **dengan** correction valid → outcome `owner_corrected`; `exactOutput` = canonical minor string dari correction; evaluation `exactUnits` = bigint correction; `markUsed(movementId, scanBatchSequence)` dipanggil dalam transaction batch scan yang sama.
   - null-exact baseline cost `rejected` + quantity usable + repair-candidate eligible **tanpa** correction → tetap `rejected`; EM-6 fail-closed seperti sekarang. Tidak ada silent inference.
   - null-exact baseline cost `rejected` tetapi quantity missing/unconvertible/conflicted atau manual-input/type/sign/reversal ineligible → tetap `rejected` sebagai ordinary conversion failure; correction untuk row itu invalid dan tidak boleh ada.
4. Setelah conversion scan selesai dan sebelum staging projection/archive writing/final write, `accessor.assertAllUsed()` wajib dipanggil; `correction_unused` menggagalkan migration sebagai `owner_correction_use_accounting_failed` sesuai amendemen EM6 additive.
5. `insertMovementStaging` (`src/db/exact-money-em6-migration.ts:239-260`): untuk rows `owner_corrected`, `unit_cost_minor` staging = correction minor, `conversion_status='owner_corrected'`. Correction-path staging hanya sah untuk row yang physical null-exact. Physical exact-existing evidence adalah authority immutable: bila row exact-existing tetap masuk success/staging path melalui baseline `already_exact`, staging memakai existing `unit_cost_minor`, bukan correction; bila baseline `rejected`, row tidak masuk success path. `exact_row_hash` = `groupHash` atas output corrected/exact sehingga EM-7 linkage tetap cryptographic. `source_row_hash` tetap hash row sumber apa adanya.
6. Column report `movements.unit_cost` mengisi `owner_corrected_count`; semua column reports membawa `ownerCorrectedCount` (`0` bila tidak applicable). Row-level report entries masuk chunked/canonical report seperti outcome lain; `ownerCorrectionEvidenceHash` dan `reconstructionEvidenceHash` adalah sparse keys yang ada hanya untuk outcome `owner_corrected`.
7. Correction unknown/duplicate/tampered/unused/already-exact/wrong-item atau workspace checkpoint/chain mismatch → migration gagal (bukan warning). Detail failure states dan digest consequences exact mengikuti kontrak r1 sections 4, 5, dan 6.

## 11. Integrasi EM-7, EM-9, EM-10

### 11.1 EM-7 (rebuild)

- EM-7 **tidak** memvalidasi ulang artifact movement-cost sebagai artifact EM-7; artifact sudah dikonsumsi single-use oleh migration EM-6. EM-7 cukup memverifikasi hash-chain/report EM-6 (`em6ReportHash` vs `exact_money_migration_reports` row slice `em6`, posture existing `src/db/exact-money-em7-migration.ts:113-135`) plus staging cryptographic linkage.
- `validateMovementStaging`/rebuild movement mengambil exact corrected units dari staging (`unit_cost_minor` termasuk rows `conversion_status='owner_corrected'`) dan membuktikan source/exact hashes seperti table lain. Dilarang copy `unit_cost` REAL dirty sebagai authority.
- Corrected units survive rebuild: test wajib membuktikan row corrected memiliki exact cost canonical di rebuild output dan `exact_row_hash` linkage valid.

### 11.2 EM-9 activation readiness

`validateExactStorageReadiness` (`src/db/exact-money-em9-cutover.ts:74-88`) ditambah predicate cost completeness (section 11.4). EM-9 **wajib** ditutup karena exact authority aktif di sana; menunggu EM-10 berarti runtime exact-only dapat masuk state yang sudah pasti gagal.

### 11.3 EM-10 retirement readiness

`validateExactReadiness` (`src/db/exact-money-em10-retirement.ts:407-418`) ditambah predicate yang sama. EM-10 boleh drop staging temporary seperti sekarang (`src/db/exact-money-em10-retirement.ts:462-464`) hanya setelah report evidence dan backup artifact final ter-verify.

### 11.4 Predicate cost completeness final (sama di EM-9 dan EM-10)

```sql
-- (a) tidak ada movement costed bertipe purchase/sale/transfer/adjust tanpa exact cost
SELECT COUNT(*) c FROM movements
WHERE type IN ('purchase','sale','transfer','adjust')
  AND unit_cost IS NOT NULL AND unit_cost_minor IS NULL;

-- (b) tidak ada reversal dari movement ber-cost exact yang sendirinya tanpa exact cost
SELECT COUNT(*) c FROM movements r
JOIN movements s ON s.id = r.reversal_of
WHERE r.type = 'reversal' AND s.unit_cost_minor IS NOT NULL AND r.unit_cost_minor IS NULL;

-- (c) tidak ada partial pair transfer out/in ber-cost berbeda untuk ref_id/item_id sama
SELECT COUNT(*) c FROM (
  SELECT ref_id, item_id, COUNT(DISTINCT unit_cost_minor) d
  FROM movements WHERE type = 'transfer' AND unit_cost_minor IS NOT NULL
  GROUP BY ref_id, item_id HAVING d > 1
);
```

Implementasi memiliki dua varian schema-aware seperti pola `retired ? … : …` existing: pada mode retired kolom legacy `unit_cost` sudah drop, sehingga predicate (a) memakai form final-table (costed berarti type masuk kategori costed dan row bukan legitimately-unvalued; join/kepemilikan cost dibaca dari exact columns). Rows yang legitimately unvalued (misalnya `bundle_out` bila domain sengaja unvalued, atau movement dengan `unit_cost` null sejak awal) **tidak** masuk predicate — test wajib membuktikan check tidak over-block domain case valid.

## 12. Interaksi WS-02 streaming dan WS-03 archive-cutoff

### 12.1 WS-02 (EM6 streaming redesign)

- WS-02 wajib memakai baseline pasca-WS-01: row report shape dengan outcome `owner_corrected` + provenance fields adalah bagian kontrak byte-exact digest v1 (`docs/ops/em6-streaming-redesign-2026-12.md` line 57, 501). Golden vector streaming diambil **setelah** WS-01 merged.
- Owner-correction lookup pada path production-scale WS-02 adalah streaming/count/hash/accessor contract sesuai EM6 R3-08 dan `docs/reviews/ws01-streaming-contract-r1-2026-12.md`: validator mengembalikan `correctionCount`, `artifactContentHash`, `validationRulesVersion`, `lookupContract`, dan `ExactMoneyMovementCostOwnerCorrectionAccessor`; artifact size budget 1 MiB tetap input byte budget tetapi bukan lisensi `ReadonlyMap` total. Materializing map kecil hanya boleh melalui fixture helper hard-capped 1024 rows dan tidak boleh untuk production/scale harness.
- Sequencing: WS-01 implementasi serial dan amendment streaming/count/hash/accessor harus selesai/terratifikasi **sebelum coding WS-02** karena keduanya menyentuh conversion semantics/scan/staging EM-6 (program R2 section 7: tidak aman paralel). WS-01 juga mendahului final integration WS-02.

### 12.2 WS-03 (archive-cutoff copy-forward) — pertimbangan baru r2

Dengan copy-forward archive-cutoff, rows lebih tua dari cutoff masuk legacy archive read-only yang disegel. Implikasi pada lane ini:

1. **Hot window**: rows dirty di dalam hot dataset wajib tercover artifact atau EM-6 gagal — tidak berubah.
2. **Baseline cost derivation**: opening inventory baseline pada cutoff membutuhkan moving-average cost per item. Bila chain cost item bergantung pada rows dirty — **termasuk rows dirty yang lebih tua dari cutoff** — derivation menghadapi evidence problem yang sama. Karena itu replay scan (section 8) wajib berjalan atas **seluruh history**, bukan hanya hot window: rows archive-era tetap discan/di-replay untuk menurunkan baseline cost yang benar, dan proof artifact baseline harus mereferensikan reconstruction evidence yang sama. Boundary manifest WS-03 harus membawa commitment terhadap baseline cost derivation proof ini.
3. **Archive sendiri tidak diperbaiki** — ia read-only evidence legacy apa adanya. Yang diperbaiki adalah exact operational database baru melalui artifact+baseline proof. Tidak ada silent rewrite ledger: archive tetap byte-locked.
4. Desain detail derivation baseline milik WS-03; lane WS-01 menyediakan primitive scan/replay/proof dan artifact contract yang dipakai WS-03. Interface ini harus disepakati sebelum WS-03d implementation.

## 13. Test matrix (semua wajib ada dan pass)

| # | test | membuktikan |
|---|---|---|
| T1 | deterministic sequence tiga purchase (12@11552.59, 8@18094.80, 15@4948.28) lalu exact sale | write-side: `unit_cost` compatibility exact-representable scale 2 dan `unit_cost_minor=1021753`; read-side: sale exact kedua berhasil, tidak self-poison |
| T2 | seeded dirty row (`unit_cost` non-null, `qty_scaled` non-null, `unit_cost_minor` NULL) lalu exact sale | fail-closed tetap terjadi; runtime tidak menebak data lama |
| T3 | sale exact dua kali berturut-turut pada item bergerak | tidak self-poison |
| T4 | transfer exact/transitional | out/in rows `unit_cost_minor` sama; compatibility cost exact-representable |
| T5 | negative adjust exact/transitional | exact cost tertulis |
| T6 | reversal dari movement clean exact | memakai cost exact sumber (bukan copy REAL) |
| T7 | reversal dari movement dirty | fail-closed evidence-internal |
| T8 | legacy input cost scale >2 pada purchase/positive adjust tanpa exact contract | ditolak caller validation error jelas; tidak ada row `unit_cost_minor NULL` lahir |
| T9 | exact contract input conflict existing | tetap berlaku, tidak regresi |
| T10 | `insertMovement` invariant: memaksa conversion failure internal | throw `exact movement cost evidence cannot be represented` sebelum insert |
| T11 | scan repair pada fixture reproduksi row 173899/739977 | klasifikasi: derived-sale eligible, legacy representable → `migration_convertible` (bukan owner correction), input-cost invalid → `manual_owner_required`, downstream → `blocked_by_manual_input_cost` |
| T12 | dua run `plan` pada snapshot byte-identical | artifact draft hash sama (determinism) |
| T13 | journal corroboration mismatch | row turun kelas `manual_owner_required` |
| T14 | transfer pair divergen dalam replay | manual required, artifact tidak dihasilkan |
| T15 | EM-6: row dirty tanpa artifact | rejected/fail-closed |
| T16 | EM-6: row dirty dengan artifact valid | `owner_corrected`, staging exact units benar, `ownerCorrectedCount`/`owner_corrected_count` terisi, sparse provenance keys exact, report hash berubah eksplisit vs tanpa artifact |
| T17 | EM-6: artifact unknown/duplicate/wrong-item/tampered/unused/already-exact | migration gagal dengan failure code/stage exact kontrak r1 |
| T18 | EM-7: corrected units survive rebuild | exact hash linkage valid, row count/hash report consistent |
| T19 | EM-9 readiness predicate | blocked bila cost incomplete; pass pada fixture corrected |
| T20 | EM-10 readiness predicate | sama; plus varian retired-schema |
| T21 | readiness predicate tidak over-block | legitimately unvalued rows tetap pass |
| T22 | HTTP regression: dirty evidence internal | bukan 400 validation; safe message; tidak expose internals |
| T23 | invariant fuzz/property existing (`tests/posting-invariants-fuzz.test.ts` dsb.) | tetap hijau |
| T24 | legacy-only sale path (tanpa exact input) | cost exact-derived, minor terisi, floor check authority tunggal |
| T25 | canonical artifact byte vectors (`ops/ws01-streaming-contract/golden-vectors.json`) | canonical bytes, numeric ordering 2-before-10, Unicode escaping, artifact/row/chain/checkpoint hash parity exact |
| T26 | streaming ingestion crash/resume | batch atomic, committed checkpoints tidak duplicate/gap, chain parity saat resume |
| T27 | workspace tamper/truncation/checkpoint mismatch | fail closed; scan tidak memakai partial/corrupt state |
| T28 | fixture compatibility map >1024 rows dan static production-map guard | helper fixture throw `fixture_map_budget_exceeded`; production path tidak materializing movement-cost `ReadonlyMap` total |
| T29 | negative sparse provenance | `ownerCorrectionEvidenceHash`/`reconstructionEvidenceHash` absent untuk outcome non-`owner_corrected`; tidak serialized null/undefined |
| T30 | artifact mencakup row ordinary-convertible | validation gagal `movement_not_cost_repair_candidate`; scan baseline tetap `converted` pada fixture kontrol tanpa artifact |
| T31 | artifact mencakup purchase/positive-adjust/manual-input-cost row atau reversal dari row itu | validation gagal `movement_not_cost_repair_candidate`; tidak ada correction yang dihasilkan |
| T32 | int64 boundary di atas `Number.MAX_SAFE_INTEGER` | insert/lookup/order memakai decimal-string/BigInt exact; tidak ada precision drift |
| T33 | artifact mencakup row exact-existing dengan legacy dirty/overscale/conflict | validation terminal `movement_already_exact`; scan control tanpa artifact tidak menulis ulang physical exact; correction tidak dianggap unused karena validation gagal sebelum scan/use-accounting |
| T34 | chain item dengan purchase inbound valid `qty=2`, `unit_cost=10` convertible, lalu null-exact sale outbound valid dengan `qty_scaled IS NULL`, legacy `qty=-1.5` convertible menjadi `-1500000`, dan legacy `unit_cost=12.345` scale 3 dirty/overscale | discovery menemukan sale target; validation/scan memakai `effectiveQtyUnits=-1500000`; replay business rules lolos dan correction `unitCostMinor='1000'` dapat menjadi `owner_corrected` |
| T35 | null-exact row dengan legacy `qty=-1.0000001` scale 7 sehingga unconvertible pada quantity scale 6 dan `unit_cost=12.345` dirty | validation artifact gagal `movement_not_cost_repair_candidate`; scan/plan mengklasifikasikan `quantity_missing_or_unconvertible`; tidak ada correction generated |

Test file targets: `tests/posting.test.ts`, `tests/posting-invariants-fuzz.test.ts`, `tests/exact-money-em6-migration.test.ts`, `tests/exact-money-em7-migration.test.ts`, `tests/exact-money-production-two-cli.test.ts`, `tests/exact-money-ws01-owner-correction-contract.test.ts`, server/API tests untuk sale error; scan/plan tool tests di lokasi konvensi repo.

## 14. Migration sequencing (timeline dalam chain)

```
pra-window (normal ops):
  1. implementasi + tests hijau + npm run verify           [owner gate section 2]
  2. deploy runtime hotfix → baris dirty baru berhenti lahir
  3. scan/plan pada production copy → draft correction payload → owner review
  4. rehearsal ulang chain EM-6..EM-10 penuh pada fixture/copy
     (conversion semantics & artifact manifest berubah — rehearsal lama INVALID)
  5. positive-chain zero-rejected proof + backup/restore drill diulang

di dalam EM-6 evidence window:
  6. writer stop → backup → restore drill pass
  7. verify ulang pada live snapshot:
       plan hash / row set berubah  → MIGRATION ABORT (rollback section 16)
       identik                    → seal artifact → artifact root EM-6
  8. EM-6 scan+staging mengkonsumsi artifact (single-use)
  9. EM-7 rebuild, EM-8 evidence, EM-9 activation (gate cost completeness),
     EM-10 retirement (gate cost completeness)
```

Catatan sequencing eksplisit:

- Lane ini harus selesai **sebelum evidence EM-6 production di-seal** dan sebelum WS-02 final integration; lane post-migration 01–17 tidak berubah ordering relatifnya.
- Archive-cutoff (WS-03) mengkonsumsi primitive replay/proof dari lane ini untuk baseline derivation (section 12.2).
- Rehearsal-at-scale copy produksi (WS-04) adalah gate final; tidak ada GO sebelum itu.
- Setelah EM-10 selesai, lane `02-movement-posting-exact-only` menghapus compatibility branches; lane ini tidak melakukan deletion cleanup itu lebih awal.

## 15. Acceptance criteria (measurable — gate G1 program R2)

1. Sale exact berulang tidak self-poison pada deterministic repro (T1–T3 pass).
2. Row dirty tanpa artifact tetap fail-closed (T2, T15 pass).
3. Row dirty dengan artifact valid menjadi `owner_corrected` dengan provenance hash lengkap; `owner_corrected_count` terisi di `exact_money_migration_column_reports` (T16 pass).
4. Corrected units survive EM-7 rebuild dengan cryptographic linkage (T18 pass).
5. Readiness cost completeness aktif di EM-9 **dan** EM-10 tanpa over-block (T19–T21 pass).
6. Semua validation failure artifact = migration gagal, tidak ada warning-silent (T17 pass).
7. HTTP dirty-state tidak lagi 400 validation (T22 pass).
8. `npm run verify` hijau penuh.
9. Rehearsal chain baru memiliki evidence artifact nyata (tanpa placeholder) yang dapat ditinjau owner di `ops/`; ringkasan verify + note eksplisit apakah scale fixture smoke dijalankan.
10. Tidak ada direct `UPDATE movements`, tidak ada trigger suspend, tidak ada runtime overlay table — diverifikasi oleh diff review.
11. Owner-correction artifact memakai canonical byte contract v1; golden vectors di `ops/ws01-streaming-contract/golden-vectors.json` pass tanpa placeholder (T25 pass).
12. Streaming ingestion/accessor contract terbukti: batch maksimum 512, workspace checkpoint/chain resume benar, lookup ber-index, dan tidak ada production total `ReadonlyMap` movement-cost (T26–T28 pass).
13. Measurement evidence kontrak r1 section 11 dikumpulkan: parser/ingestion scaling memory, semantic live-entry instrumentation, `EXPLAIN QUERY PLAN` index proof, batch atomicity, resume counters, scan integration, dan static memory guard. Full 100k–1M EM6 scale acceptance tetap milik WS-02 dan tidak boleh diklaim oleh lane ini.

## 16. Rollback design

### 16.1 Rollback runtime hotfix (sebelum migration)

- Revert release code. **Tidak ada data migration rollback yang dibutuhkan**: rows yang ditulis selama window hotfix memiliki exact cost canonical + compatibility REAL yang exact-representable; rows itu valid di semua mode lama maupun baru. Cost canonical half-up adalah semantics final EM-10, sehingga rollback software tidak membuat data ter-write menjadi salah.
- Konsekuensi jujur: rollback menghidupkan kembali bug self-poisoning untuk write baru. Karena itu rollback runtime adalah keputusan owner eksplisit, bukan prosedur default.

### 16.2 Rollback artifact (pra-seal dan post-seal)

- Draft artifact pra-window: inert — file biasa; discard tanpa aksi database.
- Sealed artifact yang belum dikonsumsi (migration abort): tetap inert; single-use consumption hanya terjadi di dalam final transaction EM-6. Abort meninggalkan database produksi untouched; artifact tidak reusable di window berikutnya karena binding window/backup — harus regenerate `verify`/`seal`.
- Post-consumption: rollback migration adalah restore-only backup rollback standard (program R2 owner decision 8); owner_corrected rows adalah bagian evidence migration dan ikut rollback bersama seluruh chain. Tidak ada mekanisme rollback parsial untuk cost saja.

### 16.3 Yang tidak pernah menjadi rollback path

Direct edit `movements`, suspend trigger `movements_no_update`, atau rewrite `unit_cost` REAL historis — dalam bentuk apa pun, pada fase apa pun.

## 17. Risiko dan mitigasi

| risiko | level | mitigasi |
|---|---|---|
| Migration evidence invalidation: artifact/runbook existing tidak berlaku setelah semantics berubah | HIGH | owner gate eksplisit, rehearsal ulang penuh, tidak dispatch paralel lane lain |
| Financial behavior change kecil tapi nyata: compatibility cost kini canonical exact minor rounded half-up, COGS/journal future dapat berbeda fraction-of-sen dari floating lama | HIGH | owner approval tertulis; ini bugfix menuju semantics final EM-10 |
| Repair mengarang cost | HIGH | eligible rows dibatasi system-derived; deterministic replay; journal corroboration; manual-required untuk input facts; artifact hash/owner approval |
| Item dirty existing tetap blocked sampai migration repair — operational outage sementara | MEDIUM | didokumentasikan jujur ke owner/runbook; satu-satunya path supported: percepat migration window dengan artifact repair |
| Circular replay dependency | MEDIUM | ordered-by-id deterministic replay, proof object per row, artifact hash stable, verification dua-run byte-identical |
| Overlap lane 09/10 input-validation/concurrency | MEDIUM | lane ini serial dan menang; lane lain rebase setelahnya |
| WS-02 rework bila baseline berubah lagi | LOW-MED | freeze semantics cost setelah WS-01 merged; perubahan berikutnya wajib owner decision |

## 18. Shortcut yang eksplisit dilarang

1. direct `UPDATE movements SET unit_cost_minor=…` atau mengubah `unit_cost` REAL historical di luar rebuild migration;
2. suspend trigger `movements_no_update` untuk "repair operational";
3. runtime overlay table/sidecar schema v26 tanpa owner architecture decision terpisah;
4. fallback runtime yang menebak cost row dirty dengan replay on-the-fly tanpa owner artifact;
5. mengubah migration agar rejected rows hanya warning;
6. contoh artifact ber-placeholder di repo;
7. menghapus compatibility branches EM-10-final sebelum waktunya (milik lane 02).

Alasannya: movements immutable ledger; artifact floating-point lama adalah evidence provenance. Repair harus owner-approved, deterministic, audited, dan masuk canonical exact columns melalui migration rebuild — bukan rewrite sembunyi-sembunyi.

## 19. Non-tujuan lane ini

- Tidak mengubah payments/drawer, sales-returns, opname, read-model accounting.
- Tidak mengimplementasikan EM-6 streaming (WS-02) atau archive-cutoff (WS-03) — lane ini hanya menyediakan primitive dan contract yang mereka konsumsi.
- Tidak menetapkan tanggal migration; tidak memberi GO production.
- Tidak mengubah `unit_price`/`discount_percent` evidence chain.

## 20. Referensi

- `lane-prompts/post-migration/11-scale-cost-evidence-fix.md` — lane prompt original (r1); dokumen ini + prompt r2 menggantikannya.
- `docs/reviews/scale-capacity-2026-12.md` — evidence P0.
- `ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json` — row-level evidence.
- `docs/ops/pre-migration-program-r2-2026-12.md` — program induk, gate G1.
- `docs/ops/em6-streaming-redesign-2026-12.md` — WS-02, kontrak baseline byte-exact.
- `docs/reviews/ws01-streaming-contract-r1-2026-12.md` — kontrak exact streaming/count/hash/accessor owner-correction movement-cost, candidate amendment XG-03/C-11.
- `docs/ops/archive-cutoff-migration-design-2026-12.md` — WS-03, konsumen baseline derivation.
- `docs/ops/exact-money-production-migration-runbook.md` — runbook yang wajib di-amendemen dan diuji ulang.
- `docs/design/exact-money-em8-capability-report.md` — zero-rejected/hash-lock posture.
