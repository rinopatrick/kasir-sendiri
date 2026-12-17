# Cutoff characterization tests — 2026-12

## Ringkasan eksekutif

Lane ini menambahkan characterization suite freeze-safe di `tests/archive-cutoff-characterization.test.ts` untuk semantics yang harus dipenuhi archive-cutoff migration. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

Batas penting: pada HEAD ini implementasi archive-cutoff copy-forward, opening-baseline production, federated reporting bridge, dan signed boundary manifest memang belum ada. Karena itu suite ini **bukan bukti bahwa migration production sudah benar**. Suite ini mengunci oracle/semantics minimum dan perilaku primitive yang sudah ada, sehingga implementasi WS-03 nanti punya executable characterization target.

Hasil utama:

1. **Moving-average deterministic tetapi tidak punya horizon convergence universal.** Pada fixture fast-moving eksplisit, transisi biaya supplier 8.000 → 9.000 baru berada di bawah delta 1 rupiah setelah **28 movements** (14 siklus sale+replenishment). Error opening baseline 500 rupiah pada fixture yang sama baru di bawah 1 rupiah setelah **26 movements**. Tetapi sales-only tidak mengubah moving average sama sekali; tidak ada `N` yang aman untuk semua item.
2. **Opening baseline harus membawa state aggregate exact**, minimal quantity, costed quantity, dan cost sum/numerator. Menyimpan rounded unit cost saja tidak cukup; fixture menunjukkan error 1 minor unit hanya dari pembulatan baseline.
3. **Piutang adalah state cutoff, bukan date cutoff.** Dokumen open/partial tetap harus ikut berapa pun umurnya. Fixture membuktikan invoice open berumur 2.164 hari tetap muncul; paid/cancelled tidak muncul sebagai open; aging boundary due-yesterday/due-today exact 1/0 hari.
4. **Federation oracle hanya benar bila partisi physical row identity exactly-once.** Union archive projection + exact rows pada fixture kecil sama dengan full report. Timestamp-leg naive menghilangkan backdated exact row; inclusive-highwater overlap menduplikasi row boundary.
5. **Hash-linking concept executable.** Archive terminal digest → exact genesis digest → signed boundary manifest digest → first post-cutover event dapat diverifikasi sebagai chain; tamper pada satu archive row mengubah terminal digest dan terdeteksi sebagai mismatch.

## Deliverable dan commits

- `tests/archive-cutoff-characterization.test.ts` — 6 characterization tests.
- `docs/reviews/cutoff-characterization-tests-2026-12.md` — report ini.
- Commit test: `56c76ab test: karakterisasi semantics archive-cutoff`, `325731e test: ukur konvergensi moving-average cutoff`.

Freeze compliance: selama lane ini hanya `tests/` dan `docs/` yang ditulis. Tidak ada push.

## Seam yang dikarakterisasi

| Area | Seam | Sifat test |
|---|---|---|
| Moving-average determinism | production `postPurchase`/`postSale` pada SQLite in-memory | characterization perilaku HEAD |
| Moving-average convergence | production posting sequence + independent rational model | measurement fixture + semantic counterexample |
| Opening baseline oracle | test-local exact aggregate oracle | executable specification karena implementation baseline belum ada |
| Piutang boundary | production `listOpenReceivableItems` dan projection schema | characterization perilaku HEAD |
| Federation oracle | test-local archive/exact row-partition oracle | executable specification karena bridge belum ada |
| Evidence hash-chain linking | production `rowEvidenceHash`/`sha256Canonical` + test-local chain shape | executable specification konsep linking |

Oracle sengaja tidak mengklaim production implementation ada. Nilai expected utama berupa literal hardcoded, bukan snapshot yang dihitung ulang dengan cara yang sama tanpa kontrol independen.

## 1. Moving-average cost determinism dan convergence

Test: `tests/archive-cutoff-characterization.test.ts:81` dan `:151`.

### Determinism

Sequence production posting yang sama dijalankan pada dua database in-memory independen:

| movement | qty | unit cost |
|---|---:|---:|
| purchase | +20 | 8.000 |
| sale | -8 | 8.000 |
| purchase | +8 | 8.200 |
| sale | -8 | 8.080 |
| purchase | +8 | 8.100 |
| sale | -8 | 8.088 |

Kedua database menghasilkan evidence identical. Final state hardcoded:

- stock quantity: **12**;
- costed quantity: **12**;
- cost sum: **97.056**;
- moving-average cost: **8.088**.

Ini membuktikan posting deterministic untuk fixture tersebut pada HEAD, sekaligus menegaskan bahwa cost authority adalah aggregate full-history movement, bukan window pendek.

### Convergence measurement: pertanyaan “berapa movements sampai delta < 1 rupiah?”

Definisi operasional yang dipakai di test: item fast-moving mulai dengan 20 unit @ Rp8.000; setiap cycle menjual 8 unit lalu replenishment 8 unit @ Rp9.000. Delta diukur terhadap biaya supplier baru stabil Rp9.000. Pengukuran dilakukan lewat production `postPurchase`/`postSale`, bukan hanya model matematis.

Karena sale dibiayai pada moving average saat itu, sale tidak menurunkan gap ke harga baru; gap menyusut saat purchase blending. Pada fixture ini faktor blending per replenishment adalah `12/20 = 0,6`, sehingga gap idealnya `1000 × 0,6^n` rupiah setelah `n` replenishment.

Measured/hardcoded points:

| movement ke- | interpretasi | delta ke Rp9.000 |
|---:|---|---:|
| 1 | sale pertama | 1.000 |
| 2 | replenishment 1 | 600 |
| 26 | replenishment 13 | 1,306069 |
| 27 | sale berikutnya | 1,306069 |
| 28 | replenishment 14 | 0,783642 |

Jadi untuk fixture typical fast-moving ini, jawaban measured adalah **28 movements**, atau **14 replenishment cycles**, sampai delta `< 1 rupiah`.

Namun ini bukan konstanta produksi. Test juga mengikat counterexample:

- opening baseline benar: 20 unit @ Rp8.000;
- opening baseline keliru: 20 unit dengan cost state seolah @ Rp8.500;
- movement stream yang sama: sale 8, purchase 8 @ Rp8.000.

Pada model exact rational, error baseline 500 rupiah baru berada di bawah 1 rupiah setelah **26 movements** (13 replenishment). Pada movement 25 error masih di atas threshold; movement 26 sudah di bawah. Ini menunjukkan baseline yang salah tidak “cepat hilang” secara guaranteed.

Counterexample paling penting: 19 sale-only movements dari 20 unit @ Rp8.000 menyisakan 1 unit tetapi cost tetap Rp8.000. Jika target biaya baru adalah Rp9.000, gap tetap Rp1.000. Sales tidak mencampur biaya baru. Karena itu **tidak ada movement horizon universal**; cost continuity archive-cutoff wajib berasal dari opening baseline exact, bukan menunggu convergence.

## 2. Opening baseline oracle di tanggal/highwater T

Test: `tests/archive-cutoff-characterization.test.ts:227`.

Fixture movement exact-integer:

| id | qty units | unit cost minor |
|---:|---:|---:|
| 1 | +3 | 1.000.000 |
| 2 | -1 | 1.000.000 |
| 3 | +1 | 1.000.100 |
| 4 | -1 | 1.000.033 |
| 5 | +2 | 1.100.000 |

Highwater baseline adalah id `3`.

Pada T, full-history aggregate dan baseline derivation sama persis:

- quantity: **3**;
- costed quantity: **3**;
- cost sum minor: **3.000.100**.

Melanjutkan movement id 4–5 dari baseline menghasilkan final state yang sama dengan full-history oracle:

- quantity: **4**;
- costed quantity: **4**;
- cost sum minor: **4.200.067**.

Negative control: bila baseline hanya menyimpan rounded average unit cost `1.000.033` minor lalu mengalikan qty, baseline value menjadi `3.000.099` minor, bukan `3.000.100`. Final continuation berbeda **1 minor unit** dari full-history oracle.

Kesimpulan semantics: opening baseline moving-average tidak boleh hanya menyimpan rounded unit cost. Ia harus menyimpan representation exact yang cukup untuk melanjutkan aggregate/rational cost, misalnya `(qty, costedQty, costSum)` atau numerator/denominator setara, plus highwater dan digest input.

## 3. Piutang/open-items boundary behavior

Test: `tests/archive-cutoff-characterization.test.ts:320` memakai production `listOpenReceivableItems` dan real SQLite projection triggers.

Fixture boundary `asOfDate = 2026-12-15` berisi:

| invoice | due date | state fixture |
|---|---|---|
| `inv-ancient-open` | 2021-01-11 | open, 11.000 outstanding |
| `inv-due-yesterday` | 2026-12-14 | open, 33.000 outstanding |
| `inv-due-today` | 2026-12-15 | partial, 11.000 outstanding dari 22.000 |
| `inv-after-cutoff` | 2026-12-20 | open, 44.000 outstanding |
| `inv-paid-before-cutoff` | 2026-12-10 | paid penuh |
| `inv-cancelled-before-cutoff` | 2026-12-10 | cancelled penuh |

Open-only output hardcoded:

1. `inv-ancient-open` — days overdue **2.164**;
2. `inv-due-yesterday` — days overdue **1**;
3. `inv-due-today` — days overdue **0**;
4. `inv-after-cutoff` — days overdue **0**.

Paid dan cancelled tidak masuk open-only. Dengan `includePaid:true`, keduanya muncul sebagai `paid`/`cancelled`, membuktikan classification projection tetap tersedia tetapi tidak termasuk state collectible.

Kesimpulan migration: completeness piutang tidak boleh memakai date cutoff saja. Semua `open`/`partial` dengan outstanding positif wajib dibawa sebagai state cutoff berapa pun umurnya. `dueBefore` pada read model adalah filter report, bukan completeness predicate migration.

## 4. Federation oracle: exact-recent + archive projection = full report

Test: `tests/archive-cutoff-characterization.test.ts:404`; fixture dimulai di `:396`.

Fixture sales activity kecil memakai physical ingestion highwater `3` dan business cutoff `2026-12-01`. Row `5` sengaja backdated: secara physical berada di exact side (`id > 3`) tetapi business date-nya `2026-11-29`, sebelum cutoff.

Untuk report range `2026-11-25` sampai `2026-12-03`, full-report oracle hardcoded:

- quantity: **7**;
- revenue: **8.400.000** minor;
- COGS: **5.640.000** minor;
- gross profit: **2.760.000** minor.

Federated union yang benar mempartisi physical row identity exactly once:

- `id <= 3` → archive projection;
- `id > 3` → exact operational rows.

Union detail yang keluar hardcoded:

```text
2:archive, 3:archive, 4:exact, 5:exact
```

Aggregate union sama persis dengan full-report oracle, tanpa missing, unexpected, atau duplicate row identity.

Negative controls:

1. **Timestamp-leg naive** memfilter archive `businessDate < cutoff` dan exact `businessDate >= cutoff`. Row exact backdated `5` hilang. Aggregate salah menjadi quantity **6**, revenue **7.200.000**, COGS **4.830.000**, gross profit **2.370.000**; detector melaporkan `missingRowIds:[5]`.
2. **Inclusive-highwater overlap** memakai exact rows `id >= 3` sementara archive juga memakai `id <= 3`. Detector melaporkan `duplicateRowIds:[3]`.

Kesimpulan semantics: physical ingestion order/highwater adalah completeness authority. Business timestamp boleh dipakai untuk classification/reporting range, tetapi tidak boleh menjadi satu-satunya partition key. Backdated/postdated boundary anomalies harus explicit dan fail-closed/quarantine sesuai canonical partition function.

## 5. Boundary evidence hash-chain linking concept

Test: `tests/archive-cutoff-characterization.test.ts:497`; verification shape di `:485`.

Fixture meng-hash tiga archive movement rows memakai production `rowEvidenceHash` dan `sha256Canonical`. Digest deterministic yang dikunci:

```text
archive terminal digest:
edceb08fe94e721236854d57daebfe3af8bb1a604404bbd8e32a5027d60bc0fc

exact genesis digest:
d0084d41cc8b14f1d8e61b2d5912e43e0285d0a4b1f514a5f74eb7c0be479d53

boundary manifest digest:
77ebd14706943c150f589761fa72a7ff7718611264f8c7c840618d1c28442bde
```

Chain shape yang diverifikasi:

```text
archive row hashes
  → archive terminal evidence digest
  → exact genesis predecessorEvidenceDigest
  → boundary manifest archiveTerminalEvidenceDigest + exactGenesisDigest
  → first post-cutover event predecessorEvidenceDigest + boundaryManifestDigest
```

Positive control: chain valid menghasilkan zero verification problems.

Negative controls:

- mengubah qty row archive id `2` dari `-4` menjadi `-5` mengubah terminal digest; genesis predecessor dan manifest archive digest terdeteksi mismatch;
- mengganti predecessor first post-cutover event dengan digest nol terdeteksi sebagai broken link.

Kesimpulan semantics: audit chain exact pasca-cutover tidak perlu menyalin ulang seluruh archive rows, tetapi genesis/manifest/first-event harus cryptographic-commit ke terminal archive digest tertentu. Verification production nanti harus recompute independently; signature saja tidak cukup.

## Semantic gaps yang tetap blocking untuk production GO

Temuan ini konsisten dengan adversarial round 21 dan tidak diubah oleh suite ini:

1. **Archive-cutoff implementation belum ada.** Tidak ada production boundary manifest, opening baseline engine, copy-forward executor, archive read-only reader, atau federated exact reporting bridge pada HEAD.
2. **Tidak ada universal movement-count convergence.** 28/26 movements hanya berlaku pada fixture eksplisit. Cutoff 14 hari tidak dapat dibenarkan oleh “cost akan converge”; cost continuity wajib exact baseline.
3. **Canonical partition function wajib ada.** Ingestion highwater dan business timestamp harus dipisah; backdated/postdated rows perlu explicit semantics dan anomaly fail-closed/quarantine.
4. **Baseline economics butuh forensic gate.** Equality baseline↔archive hanya membuktikan copying/derivation konsisten, bukan membuktikan source economically valid. Risiko adjustment-pair/revaluation dari R21-02 tetap harus ditangani terpisah.
5. **Piutang migration wajib state closure.** Open/partial tail berumur bertahun-tahun tetap collectible dan tidak boleh archive-only.
6. **Crossing reports harus fail-closed sampai bridge proven.** Tanpa provenance `archive|exact`, exactly-once row identity, baseline exclusion dari activity rows, dan reconcile ke full-conversion oracle, production GO belum aman.
7. **Boundary manifest harus commit semantic inputs.** Hash-chain linking hanya efektif bila manifest juga memuat selection predicate canonical, cutoff UTC+business interpretation, highwater, row counts/hashes, baseline algorithm/version/input/output, environment, execution window, dan owner decision reference, lalu diverifikasi independent.

## Verification

Perintah wajib sudah dijalankan pada final tree:

```text
npm run verify
```

Hasil:

- `npm run typecheck` — pass;
- `npm run check:exact-money-static` — exit 0; output hanya baselined debt existing;
- `npm test` — **1924 pass, 0 fail**;
- total duration test runner sekitar **46,2 detik**;
- isolated suite: `node --test tests/archive-cutoff-characterization.test.ts` — **6 pass, 0 fail**.

## Final answer

Characterization target archive-cutoff sekarang executable di `tests/` tanpa melanggar freeze. Jawaban paling penting untuk desain adalah negatif tetapi decisive: **jangan bergantung pada convergence moving-average atau date cutoff piutang**. Archive-cutoff hanya aman bila opening baseline exact, state-aware open-items closure, canonical physical partition, federated exactly-once reporting, dan hash-linked boundary evidence diimplementasikan serta diverifikasi independent.
