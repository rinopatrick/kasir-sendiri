# Perf Stock Query Path — 2026-12

Lane: `perf-stock-query-path`
Tanggal pengukuran: 2026-12-15
Status: implemented pada branch lane; **tidak di-push**.

## Ringkasan keputusan

Hot path checkout tidak lagi membaca saldo exact lewat view `movement_stock_exact`. Reader exact baru mengekspresikan semantics ledger signed langsung sebagai dua scalar branch:

- `qty_scaled < 0` berlaku pada `from_loc`
- `qty_scaled > 0` berlaku pada `to_loc`

Kedua branch tetap menjumlahkan `qty_scaled` integer scale-6 langsung dari immutable `movements`; tidak ada floating point, pembulatan baru, cache saldo, atau denormalized authority. Reader juga tetap fail-closed bila dual-write legacy punya movement yang relevan tanpa `qty_scaled`. Pada EM10 retired, seluruh movement item tanpa exact quantity evidence membuat pembacaan gagal.

Keputusan: **indexed ledger aggregate, tanpa migration/index baru dan tanpa balance cache**.

Trade-off yang dievaluasi:

1. **Rewrite/read langsung dengan index existing — dipilih.** Index `movements(item_id, from_loc, to_loc)` dan index item-prefixed existing cukup setelah query ditulis dalam bentuk signed branch. Biaya berubah dari scan seluruh ledger menjadi scan rows untuk item/location yang relevan.
2. **Rewrite view saja — ditolak sebagai solusi hot path.** Predikat `location_id` pada view adalah hasil derivasi dua kolom berbeda di dalam `UNION ALL`; SQLite tidak dapat mendorong predikat luar ke branch yang benar, sehingga bentuk view tetap memaksa scan global.
3. **Balance cache/projection exact — ditolak untuk lane ini.** Cache dapat O(1), tetapi menambah write amplification, trigger/backfill, rekonsiliasi, failover/restore semantics, dan risiko authority ganda. Keuntungan itu tidak diperlukan karena aggregate ledger indexed sudah sub-milidetik pada 100k+ sales dan tetap directly verifiable terhadap immutable ledger.
4. **Index covering tambahan — ditunda.** Index baru dapat mempersempit positive branch lebih jauh, tetapi menambah biaya maintenance pada write-hot immutable ledger. Index existing sudah menghilangkan full scan dan memenuhi target; tambahkan hanya bila profil item sangat panas menunjukkan scan per-item masih dominan.

`movement_stock_exact` tetap ada untuk compatibility/audit/test independent reconciliation, tetapi bukan dependency hot path checkout. Test lane membuktikan sale exact tetap berhasil setelah view tersebut di-drop pada database test.

## Baseline repro pada harness production-scale

Harness existing: `scripts/scale/rehearse-production-scale.ts` + `seed-production-scale.ts`, production profile 10.000 items, 500 customers, 3 locations, 100k sales/120 hari. Database hasil write rehearsal baseline berisi **100.002 sale documents** dan **173.906 movements** (~297 MiB file SQLite). Artefak mentah ada di `artifacts/perf-stock-query-path-2026-12/`.

Baseline checkout write rehearsal pada database yang sama:

- `sale-exact-cash`: 344,925 ms (single observation dari harness full rehearsal)
- `sale-exact-mixed-credit`: 395,631 ms (single observation)

Probe read-only item `5000`, location `1`, 30 iterasi:

| primitive | p50 | p95 | mean |
|---|---:|---:|---:|
| `movement_stock_exact` stock-only | 121,785 ms | 153,902 ms | 125,805 ms |
| missing exact evidence check lama | 0,413 ms | 0,558 ms | 0,432 ms |
| availability check lama (missing + view) | 115,966 ms | 156,703 ms | 121,537 ms |
| indexed signed branch stock-only | 0,479 ms | 0,587 ms | 0,489 ms |
| availability check indexed | 0,197 ms | 0,711 ms | 0,307 ms |

Baseline query plan exact stock lama:

```text
CO-ROUTINE movement_stock_exact
CO-ROUTINE exact_movement_deltas
COMPOUND QUERY
LEFT-MOST SUBQUERY
SCAN movements
UNION ALL
SCAN movements
SCAN exact_movement_deltas
SCAN movement_stock_exact
```

Plan indexed signed branch:

```text
SCAN CONSTANT ROW
SCALAR SUBQUERY 1
SEARCH movements USING INDEX movements_item_location_idx (item_id=? AND from_loc=?)
SCALAR SUBQUERY 2
SEARCH movements USING INDEX movements_item_id_idx (item_id=?)
```

Equality probe: 10 pasangan item/location pertama dari view dibandingkan dengan signed branch; **0 mismatch**. Unit test lane juga membandingkan purchase/sale/transfer worked example terhadap view.

## Benchmark checkout before/after pada copy database yang sama

Untuk menghindari noise seed, database rehearsal disalin menjadi dua copy byte-identical. `before` dijalankan memakai source `HEAD` lama; `after` memakai branch lane. Masing-masing membuka drawer baru lalu memposting 10 exact cash sale satu line untuk item `5000` di location `1` lewat HTTP `POST /api/sales`.

| metrik | before | after | delta |
|---|---:|---:|---:|
| sale exact cash p50 | 325,155 ms | 165,658 ms | **-159,497 ms / -49,1%** |
| sale exact cash mean | 339,393 ms | 178,509 ms | **-160,884 ms / -47,4%** |
| sale exact cash min | 301,579 ms | 136,363 ms | -165,216 ms |
| sale exact cash p95 | 442,891 ms | 243,810 ms | -199,081 ms |

Interpretasi: exact stock availability check turun dari orde ~116–122 ms menjadi sub-milidetik. Latency sale end-to-end tidak turun sebesar angka primitive penuh karena checkout masih membayar journal posting, audit events, fraud evidence, payment/allocation rows, idempotency, dan cost evidence — semuanya di luar scope lane ini. Yang penting, hot path membaik nyata dan correctness suites tetap hijau.

## Correctness verification

Targeted suite inventory + sales + transfers: **80/80 pass**, termasuk `tests/inventory-invariants-audit.test.ts` IA-1..IA-6 + IA-2R (8/8), sales return exact math/routes, receivables sale credit/API, accounting sale/inventory integration, opname transfer stock, dan transfers.

Regression test lane: `tests/perf-stock-query-path.test.ts`

1. signed branch exact sama dengan `movement_stock_exact` untuk purchase/sale/transfer dan query plan tidak memakai `SCAN movements`/`movement_stock_exact`;
2. dual-write movement tanpa `qty_scaled` gagal closed;
3. checkout exact sale tetap berhasil ketika view full-scan di-drop, membuktikan hot path tidak lagi bergantung pada view.

## Status verifikasi penuh dan known blocker baseline

- `npm run typecheck`: pass.
- Targeted inventory/sales/transfers: **80/80 pass**.
- Mutation review: mengubah sign branch `qty_scaled < 0` menjadi `qty_scaled > 0` membuat lane test merah (`mutation_exit=1`), lalu file dikembalikan; test equality memang menangkap semantic mutation.
- `npm test` pada working tree lane: **1758 pass / 1762 total / 4 fail**. Empat failure semuanya test exact-money static guard/operator chain (`exact-money-static`, `exact-money-operator-entrypoint`, `exact-money-production-two-cli`) yang gagal karena committed static baseline sudah stale terhadap referensi transitional `src/opname/stock.ts` dan `src/sales-returns/*`.
- Static guard yang sama direpro pada copy source `HEAD` sebelum perubahan lane: 6 violation yang sama. Jadi blocker verify adalah drift baseline pre-existing di base, bukan regression query stok lane. Perubahan lane memang menghapus satu baselined query lama dari `posting.ts`; itu muncul sebagai stale baseline entry tambahan karena debt benar-benar dihapus. Prune/regenerate baseline adalah owner-reviewed action dan sengaja tidak dilakukan dalam lane ini.
- Karena static guard berhenti sebelum test, `npm run verify` tidak dapat hijau sampai baseline exact-money pre-existing tersebut di-review/prune oleh owner lane yang berwenang.

Kesimpulan: correctness scope lane tetap hijau; blocker verify bersifat baseline governance pre-existing dan didokumentasikan eksplisit daripada disembunyikan atau diubah tanpa approval.
