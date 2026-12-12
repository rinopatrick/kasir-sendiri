# Evidence P0-2 — Stock Balance Projection

Tanggal pengukuran: 2026-12-12  
Branch: `perf/stock-projection`  
Schema production: v20

## Keputusan desain

Dipilih **projection incremental yang dimaintain transaksional**, bukan rebuild deterministic per request/periodik.

Alasan:

1. `movements` append-only/immutable; setiap perubahan saldo hanya berasal dari `INSERT` movement baru, termasuk reversal yang juga insert inverse row.
2. Trigger SQLite `movements_stock_balance_projection_after_insert` berada di transaksi database yang sama dengan movement posting/reversal. Rollback posting otomatis rollback projection; recovery WAL/power-loss juga atomik.
3. Trigger menangkap semua writer, termasuk service posting, opname, sales return, reversal, seed/drill, dan direct SQL fixture. Tidak ada risiko writer bypassing application-level maintenance.
4. Rebuild deterministic tetap dipakai sekali di migration v20 untuk backfill data existing. `movement_highwater_id` disimpan sebagai observability highwater movement terakhir per pasangan item/location.

`stock_balance_projection.qty` tetap numeric/REAL sesuai domain inventory dan kontrak read existing. Nilai ini adalah projection read, bukan truth baru yang menggantikan movement ledger. Integrasi exact-money dijaga: EM-7 membuat ulang trigger setelah rebuild movements; EM-10 merebuild projection dari `qty_scaled` exact authority dan trigger pasca-retirement juga membaca `qty_scaled`.

## Migration v20

Migration production v20:

1. membuat `stock_balance_projection(item_id,location_id,qty,movement_highwater_id,updated_at)` dengan primary key `(item_id,location_id)`;
2. backfill dari seluruh movement existing memakai union delta yang sama dengan view legacy;
3. membuat trigger insert yang upsert delta movement baru dalam transaksi yang sama.

Rollback dan reversal tidak membutuhkan trigger delete/update karena movement immutable; reversal adalah insert movement baru bertanda `reversal_of`.

## Dataset dan metode benchmark

Copy baseline post-write rehearsal:

- SHA256: `084f223b04389d8393c3a0d0b6cd7458939853cdfeec5f2417a056ab12ae8476`
- bytes: 280.694.784
- `user_version`: 19
- rows: 10.000 items; 173.906 movements; 100.002 sale documents; 523.814 journal lines
- seed dataset hash pre-write dari harness: `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`

Pengukuran utama before/after dilakukan back-to-back pada copy database yang sama, 20 iterasi endpoint + 30 iterasi primitive, device terikat location 1 agar profil scope/response persis harness production-scale. Before memakai source baseline HEAD yang diekstrak ke temp; after memakai source branch ini. Ini menghindari klaim endpoint dari rasio primitive dan menghindari noise perbedaan scope.

Endpoint before yang dihasilkan full rehearsal pada run pertama adalah p50 570,715 ms (20 iterasi). Angka itu dicatat sebagai cross-check historis, tetapi tabel before/after utama memakai controlled rerun back-to-back karena load mesin dan cache berbeda.

## EXPLAIN aktual

### Before — primitive production lama

SQL:

```sql
SELECT item_id, location_id, qty FROM movement_stock
```

Plan aktual:

```text
CO-ROUTINE movement_stock
CO-ROUTINE movement_deltas
COMPOUND QUERY
LEFT-MOST SUBQUERY
SCAN movements
UNION ALL
SCAN movements
SCAN movement_deltas
USE TEMP B-TREE FOR GROUP BY
SCAN movement_stock
```

### After — primitive production baru

SQL:

```sql
SELECT item_id, location_id, qty FROM stock_balance_projection
```

Plan aktual:

```text
SCAN stock_balance_projection
```

Regression test `tests/stock-projection.test.ts` mengunci plan ini: tidak boleh ada `SCAN movements`, reference ke `movement_stock`, atau temporary grouping.

## Latency distribution

Nearest-rank percentile; semua angka ms.

### Endpoint `/api/bootstrap`

| state | iterasi | response bytes | min | p50 | p95 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| before controlled | 20 | 3.488.962 | 729,690 | 804,366 | 940,704 | 1.054,392 | 822,949 |
| after projection | 20 | 3.488.962 | 427,754 | 498,872 | 632,577 | 639,243 | 509,634 |

Delta endpoint controlled: **-305,494 ms di p50**, sekitar **1,61x lebih cepat**. Ini adalah rasio endpoint yang diukur langsung, bukan ekstrapolasi dari primitive.

Samples before:

```text
762,255 729,690 792,651 789,123 831,351 819,277 807,089 886,514 868,431 940,704
732,719 847,345 856,055 796,690 774,117 804,366 837,561 757,438 771,215 1054,392
```

Samples after:

```text
583,811 464,334 508,312 510,415 461,722 470,398 458,180 498,872 500,911 529,670
427,754 484,029 476,466 639,243 468,923 502,557 541,121 482,231 551,157 632,577
```

### Primitive stock balance read

| state | iterasi | rows | min | p50 | p95 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| before `movement_stock` | 30 | 30.000 | 326,737 | 344,972 | 383,794 | 700,097 | 358,976 |
| after `stock_balance_projection` | 30 | 30.000 | 18,542 | 21,833 | 28,807 | 48,699 | 23,570 |

Delta primitive: **-323,139 ms di p50**, sekitar **15,81x lebih cepat**. Angka ini hanya menjelaskan SQLite read primitive; tidak dipakai untuk mengklaim rasio endpoint.

## Evaluasi fallback partial covering indexes

Fallback **tidak diadopsi**:

```sql
movements_neg_cover_idx ON movements(item_id, from_loc, qty) WHERE qty < 0
movements_pos_cover_idx ON movements(item_id, to_loc, qty) WHERE qty > 0
```

Alasan evaluasi:

1. Target P0-2 — bootstrap — sekarang tidak membaca `movement_stock` sama sekali, jadi covering indexes tidak mempengaruhi endpoint target.
2. Lookup availability legacy di write path (`stockAt` dan total stock untuk average cost) juga dialihkan ke `stock_balance_projection`; partial indexes tidak lagi relevan untuk hot read itu.
3. `movement_stock` legacy masih ada hanya sebagai compatibility/transitional view dan test oracle. View exact pasca-EM chain memakai `qty_scaled`, sehingga partial indexes REAL di atas juga tidak menjawab exact path.
4. Index tersebut masih bisa berguna sebagai mitigation sementara bila projection harus dimatikan/rollback, tetapi menambah dua index write amplification permanen tanpa konsumen production utama setelah projection hijau.

## Correctness dan durability evidence

- Invariant projection vs recompute-from-movements diuji untuk purchase, sale, transfer pair, reversal, idempotent replay, dan rollback transaksi.
- Migration v20 diuji dari schema v19 yang sudah berisi movement existing.
- Power-loss drill diperluas: writer menyertakan movement dalam batch committed dan partial in-flight. Setelah forced child death + WAL recovery, batch/projection committed lengkap, partial batch/movement tidak terlihat, dan projection sama persis dengan recompute.
- `node --test tests/drill/`: 6/6 pass.
- `node --test tests/scale/`: 4 pass, 1 skipped opt-in full rehearsal.
- EM-7/EM-10 runtime migration tests pass; EM-10 runtime membuktikan projection pasca-retirement sama dengan `movement_stock_exact` untuk write exact baru.

## Catatan schema versioning

Production migration lane ini hanya memakai **v20**. Harness rehearsal exact-money historical bersifat lane-local/test artifact dan targetnya dihitung dari `SCHEMA_VERSION + 1`; setelah v20 target artifact itu menjadi v21. Tidak ada production DDL lane ini yang diklaim sebagai v21/v22/v23. Owner masih dapat memutuskan apakah rehearsal historical itu ingin dinamespace ulang di luar nomor production.
