# Perf Baseline Frozen HEAD — 2026-12

Lane: `audit-perf-baseline-frozen`
Branch: `x/audit-perf-baseline-frozen`
Frozen HEAD: `caeba6041f1636e9d79ea11df66ec547c31d3d7f`
Tanggal pengukuran: 2026-12-16
Status: audit read-only; implementation `src/`, `scripts/`, `package.json`, dan `package-lock.json` **tidak diubah**. Deliverable lokal di branch; **tidak di-push**.

## Ringkasan angka baseline

Lingkungan pengukuran: Windows x64, Node.js `v26.12.1`, AMD Ryzen AI MAX+ 395, 32 logical CPUs, RAM 59.751.864.832 bytes. Angka di bawah memakai titik desimal dan dibulatkan untuk tabel sampai tiga desimal; evidence JSON mempertahankan precision empat desimal dari harness.

| Area | Baseline frozen HEAD |
|---|---:|
| Cold start server, spawn-to-listen | n=5; p50 **3821.514 ms**; mean 3725.044 ms; min 2914.028 ms; p95 4180.005 ms; max 4226.086 ms |
| `GET /api/bootstrap` warm | n=30; p50 **370.037 ms**; p95 547.546 ms; mean 393.220 ms; payload 3.487.946 bytes |
| `POST /api/sales` exact cash warm | n=30; p50 **218.464 ms**; p95 393.779 ms; mean 226.265 ms; response 392–393 bytes |
| `GET /api/items/5000/movements?view=kartu-stok&locationId=1` warm | n=30; p50 **4.030 ms**; p95 5.955 ms; payload 8.108 bytes |
| Server working set idle setelah listen | **109.668 MiB** |
| Server working set selama 20 round bootstrap steady-state | p50 **224.871 MiB**; mean 211.440 MiB; max 231.586 MiB; first 158.676 MiB; last 185.281 MiB; slope +1.400 MiB/round |
| Client SKU scan lookup hit | p50 **0.0645 microsecond/op** (10.000 lookup/sample) |
| Client cart totals + settlement, cart 20 line | p50 **147.495 microsecond/op** |
| Client cart draft write, cart 20 line | p50 **172.655 microsecond/op** |
| Client cart draft restore, cart 20 line | p50 **1320.373 microsecond/op** |

Interpretasi singkat: bottleneck POS server yang paling dominan pada fixture ini bukan scan lookup client (sub-microsecond), melainkan biaya bootstrap katalog 10.000 item dan write transaction sale end-to-end. Kartu stok item panas sudah indexed dan cepat. Angka memory steady-state menunjukkan working set sekitar 225–232 MiB saat bootstrap besar diulang, tetapi slope positif 20 round **belum cukup** untuk klaim leak karena GC/heap tidak dikontrol.

## Metodologi reproduceable

Harness deliverable: `ops/perf-baseline-2026-12/run-baseline.ts`.
Evidence mentah ter-commit: `ops/perf-baseline-2026-12/evidence/perf-baseline-frozen.json`.

Perintah canonical dari root repo:

```bash
KASIR_PERF_ARTIFACT_ROOT=/tmp/kasir-perf-baseline node ops/perf-baseline-2026-12/run-baseline.ts
```

Di Windows/Git Bash lane ini artifact root yang dipakai adalah `C:/Users/patri/AppData/Local/Temp/kasir-perf-baseline-full`. Artifact SQLite besar tidak di-commit; yang di-commit hanya JSON evidence kecil.

Konfigurasi default run final:

- `KASIR_PERF_ITERATIONS=30` untuk endpoint dan sale sample;
- `KASIR_PERF_COLD_STARTS=5`;
- `KASIR_PERF_MEMORY_ROUNDS=20`;
- 20 batch sample untuk operasi client;
- 10.000 scan/cart operation per sample untuk operasi yang terlalu cepat diukur satu-per-satu;
- 1.000 draft write/restore per sample.

### Fixture production-scale

Fixture dibuat deterministic dari harness frozen `scripts/scale/seed-production-scale.ts` pada schema migration final `user_version=25`:

- seed `20260331`;
- 10.000 items, 500 customers, 100.000 sales, 120 hari mulai `2025-12-01`, 3 locations;
- `creditSaleModulo=12`, 3 opname sessions, 50 lines/session, 1.000 transfer pairs;
- hash dataset `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`.

Row count fixture:

| Tabel/projection | Rows |
|---|---:|
| `items` | 10.000 |
| `customers` | 500 |
| `sale_documents` | 100.000 |
| `payment_allocations` | 100.000 |
| `movements` | 173.895 |
| `accounting_journal_entries` | 105.153 |
| `accounting_journal_lines` | 523.793 |
| `receivable_documents` | 8.333 |
| `cash_sessions` | 360 |
| `stock_balance_projection` | 30.000 |

Ukuran database copy sekitar 297 MiB. Item write-test: id `5000`, SKU `SKU-005000`, harga legacy `22500` (`priceMinor=2250000`), stok projection location 1 = 349 unit.

Detail reproduksi run ini: fixture pertama kali digenerate fresh dari seed deterministic; total persiapan fixture+migration tercatat 99.809 detik di mesin ini. Evidence final memakai ulang base fixture byte-stable yang sama (`fixture.reused=true`) agar tidak mengulang seed 100k-sale. Ini tidak mengubah sample karena setiap cold start dan runtime measurement memakai copy SQLite dari base fixture tersebut. Hash fixture fresh sama dengan hash production-scale yang sudah didokumentasikan di audit sebelumnya. Penting: metadata base masih berasal dari format awal sehingga `migrationMs=null`; 99.809 detik adalah total preparation/seed+migration, **bukan** migration-only time. Run clean dengan harness sekarang akan memisahkan timing migration dan seed generation.

### Server process dan cold start

Cold start diukur sebagai wall time dari `spawn(process.execPath, ['src/server/index.ts'])` sampai stdout child memuat `KasirSendiri API listening on ...`. Child process menerima:

- `KASIR_DB=<copy fixture>`;
- `KASIR_HOST=127.0.0.1`;
- `PORT=<port bebas>`.

Definisi ini memuat module load, migration no-op pada database yang sudah v25, startup dependency loading, bind/listen. Ia tidak memasukkan copy file fixture dan tidak memasukkan request pertama. Backup signing key tidak diset; normal boot tetap berhasil.

Sample individual cold start final:

| run | spawn-to-listen ms |
|---:|---:|
| 1 | 2914.028 |
| 2 | 3667.913 |
| 3 | 3995.679 |
| 4 | 3821.514 |
| 5 | 4226.086 |

Urutan menunjukkan warm OS/file-cache effect dan noise host. Karena n=5, p95 praktis mendekati max; gunakan terutama min/p50/mean/max sebagai baseline, bukan SLA.

### Endpoint server

Read endpoint diukur lewat HTTP loopback child server:

1. request pertama dicatat sebagai cold call tetapi tidak masuk distribusi warm;
2. dua warmup berikutnya juga dibuang;
3. 30 sample berikutnya membentuk min/p50/p95/max/mean.

Hasil read endpoints:

| Endpoint | n | min | p50 | p95 | max | mean | payload |
|---|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/bootstrap` | 30 | 290.970 | 370.037 | 547.546 | 583.837 | 393.220 ms | 3.487.946 bytes |
| `GET /api/items/5000/movements?view=kartu-stok&locationId=1` | 30 | 2.786 | 4.030 | 5.955 | 6.508 | 4.296 ms | 8.108 bytes |

Cold call pertama setelah server listen:

- bootstrap: 661.928 ms;
- kartu stok item 5000: 10.632 ms.

### Sale posting exact cash

Sale posting memakai endpoint exact contract `POST /api/sales`:

```json
{
  "locationId": 1,
  "cashSessionId": "<session drawer baru>",
  "idempotencyKey": "<unik per sale>",
  "lines": [{"itemId": 5000, "qtyExact": "1", "unitPriceMinor": "2250000", "discountPercentExact": "0"}],
  "payments": [{"channelCode": "cash", "amountMinor": "2250000"}]
}
```

Drawer dibuka sekali sebelum loop. Tiga sale pertama dibuang sebagai warmup write; 30 sale berikutnya masuk distribusi. Semua sale berhasil: 33 respons `201` termasuk warmup, response 392–393 bytes. First sale setelah drawer open: 263.850 ms.

| n | min | p50 | p95 | max | mean |
|---:|---:|---:|---:|---:|---:|
| 30 | 106.305 ms | **218.464 ms** | 393.779 ms | 419.360 ms | 226.265 ms |

#### Rate limit mutation yang terukur

Frozen HEAD menerapkan mutation rate limit per user untuk permission financial: burst 20 token lalu sustained 60/minute. Drawer open + sale loop menembus burst tersebut. Harness mencatat **6 respons 429**; setiap 429 dihormati dengan menunggu `retryAfterSeconds + 100 ms` lalu retry memakai idempotency key yang sama. Respons 429 tidak masuk sample latency.

Konsekuensi untuk perbandingan migrasi:

- distribusi di atas adalah latency successful sale yang diizinkan, bukan throughput maksimum tanpa throttle;
- jangan membandingkan angka ini dengan run yang diam-diam disable rate limit atau memakai banyak user;
- untuk throughput sustained satu cashier, ceiling implementation memang 60 mutation financial/menit setelah burst.

## Product search dan cart operations

Temuan arsitektur frozen HEAD: **tidak ada endpoint server `/api/product-search`, `/api/products/search`, `/api/cart`, atau route cart server-side lain**. Route POS yang relevan hanya:

- `GET /api/bootstrap` — mengirim katalog item lengkap untuk bootstrap cashier;
- `POST /api/sales` — submit sale document;
- `GET /api/items/:id/movements` — movement/kartu stok.

Product scan/search berjalan client-side dari katalog bootstrap melalui `buildItemSkuLookup`/`findItemByScan`; cart draft juga client-local di `localStorage` dengan envelope integrity, bukan endpoint API. Karena itu baseline dipisah antara (a) latency server bootstrap dan (b) biaya komputasi client aktual. Pengukuran client dilakukan di Node.js terhadap fungsi frozen yang sama, memakai in-memory storage; ini bukan browser frame timing.

Representative cart: 20 lines dari 20 item pertama bootstrap. `skuLookupBuildMs` adalah one-time cost membuat Map dari 10.000 item. Angka per-op berikut adalah microsecond per operation, dihitung dari batch.

| Operasi client POS | n batch | p50 per op | p95 per op | mean per op | catatan |
|---|---:|---:|---:|---:|---|
| Build SKU lookup 10k items | 20 | **3.071 ms/build** | 5.681 ms | 3.472 ms | one-time per bootstrap/catalog refresh |
| Scan hit `sku-005000` | 20 | **0.0645 us/op** | 0.0880 us | 0.0700 us | 10.000 lookup/sample |
| Scan miss `SKU-NOT-PRESENT` | 20 | **0.1051 us/op** | 0.2282 us | 0.1227 us | 10.000 lookup/sample |
| Scan + replace/add line mutation | 20 | **6.783 us/op** | 13.163 us | 7.684 us | termasuk array filter+push pada cart 20 line |
| Totals + payment settlement | 20 | **147.495 us/op** | 180.210 us | 149.334 us | exact-decimal arithmetic 20 line |
| Build payload `saleSubmissionPayload` | 20 | **72.944 us/op** | 100.471 us | 76.021 us | exact serialization/normalization |
| Cart draft write | 20 | **172.655 us/op** | 254.216 us | 179.759 us | JSON + base64url + integrity SHA-256 |
| Cart draft restore | 20 | **1320.373 us/op** | 1693.963 us | 1371.490 us | restore membangun Map 10.000 item tiap call |

Catatan interpretasi: restore draft mahal karena fungsi `restoreCartDraft` membangun `new Map(items.map(...))` dari seluruh katalog 10.000 item pada setiap restore. Itu tetap operasi one-time per restore sesi cashier, bukan per scan; jangan membacanya sebagai latency interaksi scan. Untuk interaksi scan rutin, lookup hit/miss sub-microsecond dan mutation line sekitar 7 microsecond.

## Memory steady-state server

Memory dibaca external dari PID child server, bukan `process.memoryUsage()` di dalam harness. Di Windows metodenya `WorkingSet64`; ini mendekati working set OS proses server. Setiap memory round menjalankan satu `GET /api/bootstrap` lalu 1.000 scan lookup client-side di harness. Scan client tidak membebani server; ia hanya menjaga aktivitas POS representative.

| Titik/seri | Working set |
|---|---:|
| Idle immediately after listen | 109.668 MiB |
| Setelah 33 bootstrap + 33 kartu stok read measurements | 232.332 MiB |
| Setelah drawer open + 33 sale posting | 106.258 MiB |
| 20 round bootstrap steady-state, min | 158.676 MiB |
| 20 round, p50 | 224.871 MiB |
| 20 round, p95 | 231.274 MiB |
| 20 round, max | 231.586 MiB |
| 20 round, first → last | 158.676 → 185.281 MiB |
| slope linear sederhana | +1.400 MiB/round |

Penurunan setelah sale menunjukkan GC/heap reuse effect yang besar. Karena harness tidak memaksa GC, tidak memisahkan heapUsed/external/ArrayBuffer, dan hanya mengambil 20 round, **slope positif ini bukan bukti memory leak**. Ia adalah baseline working-set observable yang harus dibandingkan dengan metodologi sama persis pasca-migrasi. Untuk keputusan leak, perlu lane terpisah dengan `--expose-gc`, heap metrics in-process atau inspector, dan run lebih panjang.

## Query plans pada fixture besar

`EXPLAIN QUERY PLAN` dijalankan terhadap copy runtime fixture setelah measurement. Copy ini memiliki 33 sale measurement tambahan dibanding base; bentuk plan tidak bergantung pada delta kecil tersebut. Output lengkap ada di evidence JSON.

### Katalog/bootstrap

```text
SELECT id, sku, name, price, unit FROM items ORDER BY name
SCAN items USING INDEX items_name_idx
```

```text
SELECT item_id, location_id, qty FROM stock_balance_projection
SCAN stock_balance_projection
```

Bootstrap membaca seluruh katalog 10.000 items dan seluruh projection 30.000 rows. Plan memakai index ordering untuk items, tetapi tetap full scan dataset; ini konsisten dengan payload 3,49 MB dan latency ratusan ms.

### Sale availability / stock check exact

```text
SCAN CONSTANT ROW
SCALAR SUBQUERY 1
SEARCH movements USING INDEX movements_item_location_idx (item_id=? AND from_loc=?)
SCALAR SUBQUERY 2
SEARCH movements USING INDEX movements_item_id_idx (item_id=?)
```

Missing exact-evidence check memiliki bentuk plan yang sama. Negative/outgoing branch memakai `(item_id, from_loc)`; positive/incoming branch hanya item-prefixed lalu memfilter `to_loc`/`qty_scaled`. Untuk item yang sangat panas di banyak lokasi, positive branch masih dapat tumbuh dengan jumlah movement item. Untuk item 5000 fixture ini, end-to-end kartu stok tetap p50 4.030 ms.

### Idempotency dan sale document lookup

```text
SELECT payload_hash FROM posting_requests WHERE idempotency_key = ?
SEARCH posting_requests USING INDEX sqlite_autoindex_posting_requests_1 (idempotency_key=?)
```

```text
SELECT ... FROM sale_documents WHERE ref_id = ?
SEARCH sale_documents USING INDEX sqlite_autoindex_sale_documents_1 (ref_id=?)
```

Keduanya point lookup indexed.

### Journal besar

```text
SELECT ... FROM accounting_journal_entries
WHERE source_type = 'sale' AND source_id = ?
ORDER BY document_date DESC, id DESC

SEARCH accounting_journal_entries USING INDEX accounting_journal_source_idx (source_type=? AND source_id=?)
USE TEMP B-TREE FOR ORDER BY
```

Lookup source indexed, tetapi ordering membutuhkan temp B-tree karena index tidak covering ordering `(document_date,id)`.

```text
SELECT ... FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no
SEARCH accounting_journal_lines USING INDEX sqlite_autoindex_accounting_journal_lines_1 (journal_id=?)
```

Primary key `(journal_id,line_no)` dipakai sesuai harapan.

### Kartu stok item/location

```text
SEARCH m USING INDEX movements_item_id_idx (item_id=?)
SEARCH lf USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH lt USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH f USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
```

Query tidak full-scan `movements`; ia scan semua movement item 5000 lalu melakukan PK lookups ke locations/fraud evidence. Ini menjelaskan latency endpoint kecil pada fixture saat ini, tetapi biaya tetap linear terhadap movement count item tersebut.

### Open receivables untuk credit policy

```text
SEARCH rd USING COVERING INDEX receivable_documents_customer_due_id_idx (customer_id=?)
SEARCH rod USING INDEX sqlite_autoindex_receivable_outstanding_projection_1 (receivable_id=?)
```

Path customer+projection indexed; tidak ada scan ledger receivable global.

## Relasi terhadap audit performance sebelumnya

- `perf-stock-query-path-2026-12.md` mengukur lane optimization spesifik dan melaporkan exact cash p50 after sekitar 165.658 ms pada copy fixture/metodologi lane itu. Angka frozen HEAD lane ini 218.464 ms tidak boleh dibaca sebagai improvement tambahan karena mesin, run, warmup, rate-limit handling, dan state fixture berbeda. Gunakan angka lane ini hanya sebagai baseline frozen HEAD untuk perbandingan pasca-migrasi yang menjalankan harness sama.
- `scale-revalidation-2026-12.md` melaporkan bootstrap warm sekitar 340.559 ms pada run sebelumnya; baseline lane ini 370.037 ms masih dalam orde yang sama, dengan payload identik sekitar 3,49 MB. Perbedaan menunjukkan noise/host/run variance, bukan kesimpulan regression/improvement.
- `scripts/cold-start-benchmark.ts` yang sudah ada memakai fixture kecil berbeda dan login/kartu-stok pertama; baseline lane ini mengukur spawn-to-listen child process pada production-scale fixture 100k sales.
- Review sebelumnya mengkritik memory in-process harness. Lane ini membaca working set externally dari PID server child, tetapi tetap belum memisahkan GC/heap; keterbatasan dinyatakan eksplisit.

## Keterbatasan dan non-findings

1. **Tidak ada server-side product-search atau cart endpoint untuk diukur.** Menganggap bootstrap sebagai “product search latency” akan salah; bootstrap adalah catalog transfer one-time, sedangkan scan adalah Map lookup client.
2. Pengukuran dilakukan di satu mesin Windows workstation melalui loopback HTTP. Angka absolut tidak portable; yang valid adalah perbandingan before/after pada mesin, Node, fixture hash, dan konfigurasi yang sama.
3. n=5 cold start cukup untuk baseline rentang tetapi tidak untuk tail latency robust. Outlier pertama menaikkan mean.
4. Sale latency adalah successful-write latency di bawah rate-limit retry policy; bukan throughput stress test.
5. Memory slope 20 round belum membuktikan leak atau stabilitas jangka panjang.
6. Query plan tidak sama dengan execution timing per query; timing end-to-end endpoint tetap diperlukan karena sale mencakup banyak statements, triggers, journal, fraud evidence, audit, dan constraint checks.
7. Fixture berada pada schema v25 transitional/dual-write exact-money state; exact contract HTTP dipakai, tetapi exact-money authority/retirement lane lanjutan belum aktif pada database ini. Perbandingan pasca-migrasi harus mencatat perubahan state schema tersebut secara eksplisit.
8. Artifact SQLite besar berada di temp directory dan tidak dimaksudkan untuk commit. JSON evidence tidak memuat session token/device secret fixture.

## Rekomendasi pemakaian baseline pasca-migrasi

1. Jalankan harness yang sama persis di commit baseline dan commit pasca-migrasi pada mesin yang sama, berurutan, tanpa beban besar lain.
2. Cocokkan `head`, schema `user_version`, dataset hash, row counts, Node version, dan `implementationSurfaceStatus` sebelum membandingkan angka.
3. Gunakan p50 untuk central tendency dan p95/max untuk tail; jangan membandingkan single observation dari harness lama.
4. Untuk sale, pertahankan rate-limit retry semantics atau explicitly mengukur konfigurasi throughput berbeda; jangan mencampur kedua mode.
5. Untuk memory, jika migrasi menyentuh serialization/bootstrap/query pipeline, tambahkan lane follow-up dengan GC/heap metrics sebelum menyimpulkan leak.

## Verifikasi

Percobaan verification pertama sebelum dependency workspace tersedia gagal cepat dengan `'tsc' is not recognized` karena `node_modules` tidak ada. `npm ci` kemudian dijalankan dan menginstal 27 paket tanpa mengubah `package.json`/`package-lock.json`.

Hasil `npm run verify` final setelah `npm ci`: **PASS, exit code 0**.

Rincian output:

- `npm run typecheck` (`tsc --noEmit`): pass tanpa error;
- `npm run check:exact-money-static`: pass; output hanya mencetak entri `baselined debt` yang memang sudah di-baseline, bukan violation baru;
- `npm test`: **1855 pass / 1855 total, 0 fail, 0 skipped**, duration 56443.3816 ms.

Tidak ada flaky failure `tests/accounting-performance.test.ts` pada run ini.
