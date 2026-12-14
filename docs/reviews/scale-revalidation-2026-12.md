# Revalidasi Performance Scale 100k Sales — 2026-12 (lane r2)

Lane: `audit/scale-revalidation-r2` (pengganti sah `audit/scale-revalidation` yang gagal sebelum startup, `Pi RPC new_session timed out`).
Sifat: read-only terhadap kode produksi. Tidak ada file produksi yang diubah; output lane ini hanya dokumen + artifacts.
Baseline pembanding: `docs/reviews/performance-index-analysis-2026-12.md` (selanjutnya "dokumen baseline").

## Ringkasan eksekutif

| area | baseline (dokumen 2026-12) | HEAD sekarang | verdict |
|---|---|---|---|
| POS search (scan lookup) | miss p50 1,419 ms / last-hit 1,240 ms per lookup | miss p50 **0,000025 ms**, hit 0,000023 ms | **DELIVERED** (~55.000x, O(n) → O(1) `Map`) |
| `/api/bootstrap` | p50 510,025 ms (30 iter, 3.488.962 bytes) | p50 **340,559 ms** warm / 384,919 ms harness cold-start, payload identik | **DELIVERED sebagian** (~1,3–1,5x; bottleneck bergeser ke serialisasi/auth, bukan stock scan) |
| piutang open-items | p50 132,315 ms, response 1.623.172 bytes (full set) | p50 **64,359 ms** warm, response 238.601 bytes (page 500 rows + keyset cursor) | **PARTIAL** — pagination delivered (payload 6,8x lebih kecil) tetapi latency hanya ~2x karena query masih mematerialisasi agregat seluruh allocations |
| fraud findings batched | endpoint p50 42,951 ms; SQL loop 201 statements p50 28,894 ms | SQL batched (3 statements) p50 **5,979 ms**; endpoint p50 **92,473 ms** warm | **SQL DELIVERED (4,8x), endpoint REGRESSION ~2,2x** |
| trial balance SQL | endpoint p50 10.058,089 ms; prediksi SQL aggregate 1.008 ms | endpoint p50 **1.360,681 ms**; primitive SQL aggregate p50 1.244 ms | **DELIVERED** (~7,4x endpoint, sesuai prediksi) |
| kartu stok projection | endpoint p50 15,568 ms; primitive 0,214 ms | endpoint p50 **8,900 ms** warm; primitive exact p50 1,116 ms | **TIDAK ADA REGRESI** endpoint; primitive SQL 5x lebih lambat tetapi masih di noise-floor sub-ms |
| income-statement (bonus) | p50 5.824,496 ms | p50 **595,224 ms** | **DELIVERED** (~9,8x) |
| exact-only runtime | — | **TIDAK TERUKUR — migrasi exact-only mustahil di scale 100k** | **P0 BLOCKER** (lihat §5) |

Tiga temuan utama:

1. **P0/P1 read improvements mayoritas benar-delivered**: trial balance ~7,4x, income statement ~9,8x, POS search menjadi O(1), bootstrap membaik, kartu stok tidak regresi.
2. **Regresi endpoint fraud findings (~2,2x)** meskipun batching SQL-nya delivered — regresi berada di luar query plan (overhead endpoint/non-SQL), perlu lane tersendiri.
3. **P0 blocker exact-only**: migrasi exact-only tidak bisa dijalankan sama sekali pada dataset 100k — `canonicalJson` menolak array lebih dari 500 entries saat membangun semantic snapshot. Konsekuensinya runtime exact-only **tidak dapat diukur** di scale ini dan migrasi production scale nyata akan gagal. Ini sendiri adalah regresi/ketidaksiapan scale paling serius yang ditemukan lane ini.

## 1. Metode reproduksi

### Dataset

Harness existing `scripts/scale/rehearse-production-scale.ts` (`KASIR_SCALE_REHEARSAL=1`), profile production-scale yang sama dengan dokumen baseline:

- items 10.000, customers 500, sales 100.000, movements total 173.895, journal lines 523.793
- database post-write **308.588.544 bytes** (baseline: 280.637.440 pre-write)
- dataset hash canonical: `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`
- benchmark item id 5000, endDate `2026-03-30`, seed 129,3 detik
- artifact root harness di luar repo (`%TEMP%\kasir-scale-r2-*`), sesuai desain harness
- Node v26.12.1, Windows worktree, `npm ci` bersih (28 paket, 0 vulnerabilities)

### Dua lapis pengukuran

1. **Harness endpoint** — 15 iterasi per endpoint, tanpa warmup (cold-ish), via HTTP loopback dengan session owner. Angka ini setara metodologi dokumen baseline.
2. **Supplemental measurement** (`artifacts/scale-revalidation-2026-12/supplemental-measurement.ts`) — copy read-write dari database harness, probe owner tambahan (direct-provisioned, tidak mengubah data seed), warmup 3–6 iterasi lalu 30 iterasi per endpoint, plus query primitive dan `EXPLAIN QUERY PLAN` untuk setiap query produksi. Fraud fixture meniru dokumen baseline: 500 findings/scan run, 3 sources per finding, 100 reviewed.

Perbedaan metodologi penting: harness tidak melakukan warmup, sehingga p50-nya memuat biaya cold-start JIT/query preparation (terlihat ekstrem pada kartu stok, lihat §4.6). Angka warm dipakai untuk verdict regresi; angka harness dilaporkan apa adanya.

## 2. Hasil endpoint — before/after

### Harness (15 iterasi, tanpa warmup)

| endpoint | baseline p50 ms | HEAD p50 ms | HEAD min/p95 ms | ratio | response |
|---|---|---|---|---|---|
| `/api/bootstrap` | 510,025 | 384,919 | 329,936 / 483,208 | 1,32x | 10.000 items (payload identik 3.488.962 bytes di supplemental) |
| `/api/piutang/open-items?asOfDate=2026-03-30` | 132,315 | 124,507 | 99,477 / 165,394 | 1,06x | 500 rows/page vs full set baseline |
| `/api/items/5000/movements?view=kartu-stok` | 15,568 | 66,305 | 18,582 / 116,532 | lihat §4.6 | 8.108 bytes identik |
| `/api/accounting/trial-balance?asOf=2026-03-30` | 10.058,089 | 1.360,681 | 1.210,491 / 1.516,198 | **7,39x** | 3.814 bytes |
| `/api/accounting/income-statement` | 5.824,496 | 595,224 | 515,034 / 681,778 | **9,79x** | 663 bytes |

### Supplemental warm (30 iterasi setelah warmup)

| endpoint | baseline p50 ms | HEAD p50 ms | HEAD min/p95 ms | ratio | bytes |
|---|---|---|---|---|---|
| `/api/bootstrap` | 510,025 | 340,559 | 268,450 / 379,819 | **1,50x** | 3.488.962 (identik baseline) |
| `/api/piutang/open-items` | 132,315 | 64,359 | 58,229 / 102,925 | **2,06x** | 238.601 vs 1.623.172 (6,8x lebih kecil) |
| `/api/items/5000/movements?view=kartu-stok` | 15,568 | 8,900 | 7,983 / 10,761 | **1,75x lebih cepat** | 8.108 (identik) |
| `/api/fraud/findings` | 42,951 | 92,473 | 58,882 / 132,636 | **0,46x — REGRESSION 2,16x** | 105.300 vs 89.211 |

## 3. Query primitive — before/after

| primitive | baseline p50 ms | HEAD p50 ms | catatan |
|---|---|---|---|
| POS scan lookup (missing, worst case) | 1,419 | 0,000025 | `buildItemSkuLookup` + `findItemByScan` — Map O(1); build index sekali p50 3,565 ms untuk 10k items |
| stock balance projection read | 290,152 (view `movement_stock`); 30,783 (eksperimen projection) | 16,991–25,067 | `SCAN stock_balance_projection` — projection transaksional P0-2 terimplementasi, bahkan lebih cepat dari eksperimen baseline |
| trial balance SQL aggregate | 1.008,499 (prediksi/eksperimen) | 1.244,118 | sesuai prediksi dokumen baseline |
| piutang first-page SQL (replika) | 92,166 (first-500 eksperimen) | 74,643 | hanya ~1,2x — agregat allocations tetap penuh |
| piutang service aktual (`listOpenReceivableItems`) | — | 77,287 | service ≈ SQL: overhead linkage validation kecil karena shape dominan `sale` short-circuit |
| kartu stok exact projection SQL | 0,214 | 1,116 | 5x lebih lambat di primitive, tetapi absolute sub-ms — noise floor |
| kartu stok service (`getStockCard`) | — | 3,198 | akumulasi running balance di JS |
| fraud batched SQL (3 statements) | 28,894 (loop 201 statements); 1,690 (prediksi batch) | 5,979 | 4,8x lebih cepat dari loop; 3,5x lebih lambat dari prediksi batch, masih acceptable |

## 4. EXPLAIN QUERY PLAN evidence (HEAD)

### 4.1 Trial balance — index hidup, DELIVERED

```text
SCAN l USING INDEX accounting_journal_lines_account_idx
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
```

Baseline sebelum rewrite: `SCAN l USING INDEX sqlite_autoindex_accounting_journal_lines_1` + temp B-tree sort atas 523.793 rows mentah. Index `accounting_journal_lines_account_idx` sekarang hidup dan query agregat streaming. Sisa biaya (~1,2–1,5 s) inheren untuk agregasi full-period 523k lines; improvement 7,4x endpoint delivered sesuai prediksi P0-1.

### 4.2 Stock balance projection — DELIVERED

```text
SCAN stock_balance_projection
```

P0-2 terimplementasi: projection table transaksional menggantikan dua full scan `movements` (173.895 rows) per bootstrap. Primitive turun dari 290 ms ke ~17–25 ms (~12–17x). Bootstrap endpoint hanya membaik 1,3–1,5x karena sisa biaya sekarang di serialisasi 3,5 MB payload + auth/permission, bukan scan.

### 4.3 Piutang open-items — PARTIAL, agregat masih tidak terbatas

EXPLAIN query produksi aktual (diekstrak verbatim dari `src/receivables/read-models.ts` via `artifacts/scale-revalidation-2026-12/explain-piutang-actual.ts`):

```text
MATERIALIZE allocation_totals
SCAN pa USING INDEX receivable_payment_allocations_receivable_idx
SEARCH pd USING INDEX sqlite_autoindex_receivable_payment_documents_1 (id=?)
SEARCH rd USING INDEX receivable_documents_origin_idx (origin_location_id=?)
CORRELATED SCALAR SUBQUERY 1
SEARCH jl / obl / obb / je  (opening-balance linkage validation)
SEARCH c USING INDEX sqlite_autoindex_customers_1 (id=?)
SEARCH rd USING INDEX sqlite_autoindex_receivable_documents_1 (id=?)
BLOOM FILTER ON at (receivable_id=?)
SEARCH at USING AUTOMATIC COVERING INDEX (receivable_id=?) LEFT-JOIN
SEARCH rc ... LEFT-JOIN
SEARCH cp ... LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY
```

Masalah yang tersisa, sesuai kekhawatiran P1-3 di dokumen baseline:

1. `MATERIALIZE allocation_totals` memproses **seluruh** `receivable_payment_allocations` (100k rows di dataset ini) pada setiap page request — limit 500 tidak membatasi agregasi.
2. `AUTOMATIC COVERING INDEX` pada join ke derived view masih ada — sinyal bentuk query/view tidak selective (persis peringatan P1-3 poin 6).
3. `USE TEMP B-TREE FOR ORDER BY` tetap ada.
4. Correlated linkage validation (exact-only semantics) ada di plan tetapi bukan driver biaya untuk shape dominan `sale` — service aktual (77 ms) ≈ SQL tanpa linkage penuh (75 ms), beda ~3%.

Verdict: pagination + keyset cursor delivered secara API (payload 6,8x lebih kecil, latency warm 2x), tetapi improvement latency tidak akan berlanjut seiring pertumbuhan allocations — **regresi laten** yang harus dijadwalkan (projection outstanding materialized, sesuai rekomendasi P1-3 asli).

### 4.4 Fraud findings — batching DELIVERED di SQL, endpoint REGRESSION di luar SQL

```text
-- main: SCAN fraud_findings USING INDEX fraud_findings_detected_idx
-- reviews batched: SEARCH fraud_finding_reviews USING INDEX fraud_finding_reviews_finding_idx (finding_id=?)
                  + USE TEMP B-TREE FOR LAST TERM OF ORDER BY
-- sources batched: SEARCH fraud_finding_sources USING INDEX sqlite_autoindex_fraud_finding_sources_1 (finding_id=?)
```

Tiga statements menggantikan 201. SQL primitive p50 5,979 ms vs 28,894 ms loop baseline — **4,8x, P1-4 delivered di SQL layer**. Index existing dipakai dengan benar.

Namun endpoint p50 warm **92,473 ms vs baseline 42,951 ms — regresi 2,16x**. Karena SQL hanya ~6 ms, ~86 ms berada di luar query: kandidat biaya adalah audit write `fraud.read` per request (memang dilakukan read model, sudah ada di baseline), permission/capability resolution, dan serialisasi 105 KB. Response bytes sedikit lebih besar dari baseline (105.300 vs 89.211) karena fixture shape, tetapi tidak menjelaskan 50 ms. Distribusi warm stabil (min 58,9) sehingga ini bukan noise. **EXPLAIN membuktikan regresi ini bukan query-plan regression** — perlu profiling endpoint (lane terpisah); tidak boleh diatribusikan ke batching.

### 4.5 Kartu stok — tidak ada regresi

```text
SEARCH m USING INDEX movements_item_id_idx (item_id=?)
SEARCH lf/lt/f USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
```

Exact projection query memakai `movements_item_id_idx` — selective. Primitive 1,116 ms vs baseline 0,214 ms (5x) tetapi absolute tetap sub-ms; endpoint warm p50 8,900 ms malah **lebih cepat** dari baseline 15,568 ms. Angka harness cold 66,305 ms murni artefak tanpa-warmup (min harness 18,582; distribusi supplemental stabil di 8–11 ms). Verdict: exact-only read path kartu stok **tidak regresi** di scale 100k.

## 5. Exact-only runtime — P0 BLOCKER, tidak terukur

Pertanyaan lane "ada regresi dari exact-only runtime?" **tidak dapat dijawab dengan pengukuran**, karena:

1. **Harness schema state v23 bukan exact-only migrated.** Database harness hasil `applyMigrations` adalah `user_version=23` dengan kolom dual-write (`qty_scaled`, `unit_cost_minor` ada; kolom legacy `qty`, `unit_cost`, `price` masih ada); tabel `exact_money_cutover_states` dan `exact_money_em10_retirement_state` **tidak ada**. Semua angka di atas mengukur runtime kompatibilitas/dual-write di schema v23, bukan runtime exact-only (EM-6→EM-10) yang sebenarnya. Ini gap harness yang precise dan direproduksi via `artifacts/scale-revalidation-2026-12/inspect-scale-state.ts` + `schema-state.txt`.

2. **Migrasi exact-only mustahil di scale ini.** Replika smallest reproducible (`artifacts/scale-revalidation-2026-12/migrate-scale-exact-only.ts`) menjalankan chain migrasi EM-6→EM-8 (helper yang sama dengan test suite, memakai lib produksi `src/lib/exact-money-semantic-snapshot.ts` → `src/lib/canonical-json.ts`) terhadap copy database 100k. Gagal deterministik sebelum migrasi schema dimulai:

   ```text
   canonical json array exceeds maximum breadth
     at canonicalJson (src/lib/canonical-json.ts:147)
     at buildExactMoneySemanticSnapshot (src/lib/exact-money-semantic-snapshot.ts:44)
   ```

   `canonicalJson` menolak array lebih dari **500 entries**; semantic snapshot atas tabel items (10.000 rows) saja sudah melampaui. Chain evidence/verifikasi exact-only — termasuk path yang dipakai operator entrypoint produksi — memakai builder in-memory yang sama, sehingga kegagalan ini bukan artefak test helper: setiap database nyata dengan >500 rows per semantic table tidak dapat dimigrasi. Bukti lengkap: `exact-only-migration.log` / `exact-only-migration.json`.

Ini adalah temuan paling serius lane ini: **runtime exact-only tidak hanya belum terukur — ia tidak dapat diinstal** pada scale production yang direpresentasikan harness. Rekomendasi: P0 baru — streaming/chunked canonical snapshot (atau breadth guard yang sadar-skala) sebelum exact-only cutover dapat divalidasi; lalu ulangi pengukuran lane ini di runtime termigrasi.

## 6. Harness gaps yang terdokumentasi

1. Harness tidak mengukur `/api/fraud/findings` dan tidak menanam fraud fixture — supplemental artifact menutup gap ini dengan fixture meniru dokumen baseline (500 findings, 100 reviewed, 3 sources/finding).
2. Harness tidak melakukan warmup — p50 cold-start menyesatkan untuk endpoint ringan (kartu stok tampak 4x regresi padahal warm 1,75x lebih cepat). Rekomendasi: tambah warmup 3 iterasi sebelum timing.
3. Harness schema v23 tidak exact-only (lihat §5) — pertanyaan regresi exact-only tidak bisa dijawab harness sekarang bahkan jika migrasi diperbaiki, karena seed menulis kolom legacy dual-write.
4. Iterasi endpoint berat dibatasi 15 — cukup untuk p50 kasar, tapi p95 noisy.
5. `npm run verify` di lane ini exit code 1 dengan log test yang tidak menunjukkan satupun test gagal (semua baris `✔`, stream output terpotong saat sesi terputus). Karena lane tidak mengubah kode produksi, ini tidak memblokir validitas pengukuran; status verify exact di HEAD dicatat sebagai **inconclusive, perlu re-run di lane lain**.

## 7. Artifacts

Semua di `artifacts/scale-revalidation-2026-12/` (force-added; direktori `artifacts/` ada di `.gitignore` repo):

| file | isi |
|---|---|
| `scale-rehearsal-report.json` | output mentah harness 100k (endpoint latencies, write ops, dataset hash) |
| `scale-rehearsal-runner.log` | log run harness |
| `supplemental-measurement.ts` | smallest reproducible supplemental measurement (warm endpoints, primitives, EXPLAIN, POS microbench, fraud fixture) |
| `supplemental-measurement.json` / `.log` | hasil mentah supplemental |
| `explain-piutang-actual.ts` / `piutang-actual-explain.txt` / `.json` | EXPLAIN query piutang produksi verbatim (konstanta SQL diekstrak dari source) |
| `inspect-scale-state.ts` / `schema-state.txt` | bukti schema state v23 / tidak exact-only |
| `migrate-scale-exact-only.ts` / `exact-only-migration.log` / `.json` | repro P0 blocker migrasi exact-only |
| `verify.log` | output `npm run verify` (truncated, inconclusive) |

Database copy hasil migrasi/pengukuran berada di `%TEMP%` dan tidak masuk repo.

## 8. Rekomendasi tindak lanjut (prioritas)

1. **P0-baru — perbaiki canonical snapshot scale** (breadth 500 → streaming/chunked), syarat mutlak exact-only cutover production maupun pengukuran ulang lane ini.
2. **Lane fraud endpoint regression** — profiling overhead non-SQL (~86 ms/request) pada `/api/fraud/findings`; SQL batching sudah benar.
3. **P1-3 lanjutan — projection outstanding materialized** untuk piutang; `MATERIALIZE allocation_totals` + `AUTOMATIC COVERING INDEX` adalah regresi laten seiring growth allocations.
4. **Perbaiki harness**: warmup, fraud fixture, exact-only schema path setelah blocker (1) selesai.
