# Evidence implementasi P2-5 — catalog/index hygiene

Tanggal: 2026-12-13
Lane: `perf-catalog-hygiene`

## Scope yang diimplementasikan

- Migration production v22 menambahkan:
  - `items_name_idx ON items(name)`
  - `movements_item_id_idx ON movements(item_id, id)`
- Scan/lookup kasir client memakai `Map` SKU ternormalisasi yang dibangun ulang hanya saat array `bootstrap.items` berubah.
- Kartu stok tidak mengubah write path `movements`; hardening hanya index read/query-plan sesuai rekomendasi dokumen.

## EXPLAIN QUERY PLAN

Fixture minimal di-upgrade dari schema v19 ke v22 pada database in-memory yang sama. Query kartu stok memakai bentuk SQL production `getItemMovements(..., itemId, locationId)` dengan join lokasi dan fraud evidence serta predicate `(qty < 0 AND from_loc = ?) OR (qty > 0 AND to_loc = ?)`.

### `getItems()` / `ORDER BY name`

Sebelum (v19):

```text
SCAN items
USE TEMP B-TREE FOR ORDER BY
```

Sesudah (v22):

```text
SCAN items USING INDEX items_name_idx
```

### Kartu stok item-location, `ORDER BY m.id DESC`

Sebelum (v19):

```text
SEARCH m USING INDEX movements_item_location_idx (item_id=?)
SEARCH lf USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH lt USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH f USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY
```

Sesudah (v22):

```text
SEARCH m USING INDEX movements_item_id_idx (item_id=?)
SEARCH lf USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH lt USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH f USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
```

Regression test: `tests/catalog-hygiene-schema.test.ts` memverifikasi keberadaan index, upgrade v19→v22, dan dua query-plan di atas.

## Timing worst-case scan miss client

Harness synthetic lokal: 10.000 item, scan miss `"missing-scan"`, Node.js v26.12.1 di mesin Windows lane ini. Angka dinormalisasi per lookup dari batch berulang; ini microbenchmark client-side, bukan SLA endpoint.

| implementasi | batch per sample | samples | p50/lookup | p95/lookup | mean/lookup |
|---|---:|---:|---:|---:|---:|
| before: `items.find(...)` linear miss | 50 | 80 | 0,260234 ms | 0,350836 ms | 0,266778 ms |
| after: `Map` lookup miss | 10.000 | 80 | 0,00002978 ms | 0,00004575 ms | 0,00003212 ms |

Speedup p50 pada harness yang sama: ±8.738,5x (sekitar delapan ribu kali pada microbenchmark murni). Rasio ini tidak boleh diekstrapolasi sebagai rasio endpoint/UX end-to-end; artinya hanya menghilangkan scan linear JavaScript per input. Biaya pembangunan `Map` satu kali per bootstrap/perubahan `bootstrap.items` pada fixture yang sama: p50 1,9593 ms, p95 2,5683 ms. Biaya ini menggantikan scan berulang untuk setiap input miss/hit di akhir catalog.

Konteks dokumen analisis production-scale sebelumnya mencatat worst-case miss client p50 1,419 ms. Angka baseline lokal di atas lebih rendah karena metode batching/mesin berbeda; perbandingan before/after yang sah adalah dua baris harness yang sama di tabel.

## Behavioral compatibility

- Semantik kasir tetap exact-match SKU, bukan partial search.
- `scan.trim().toLowerCase()` dan `sku.toLowerCase()` sama dengan implementasi lama.
- Jika fixture tidak valid berisi duplikat case-folded SKU, item pertama dalam array bootstrap tetap menang, sama seperti `.find`.
- Regression test: `tests/kasir-model.test.ts` dan wiring guard `tests/client-kasir-performance.test.ts`.

## Keputusan/batasan tersisa

- v20/v21/v23 tetap milik lane lain. Integrator/owner tetap harus mengunci ordering final saat menggabungkan lane; migration lane ini sengaja additive dan tidak bergantung pada write path lane lain. Lane ini tidak boleh dirilis standalone ke database production sebelum integrasi karena `user_version` bersifat monoton: database yang sudah naik ke v22 tidak akan menjalankan migration v20/v21 saat lane-lane itu digabung kemudian.
- Tidak ada hardening kartu stok tambahan yang diambil karena dokumen hanya merekomendasikan index `(item_id,id)` sebagai hardening read-side; pagination/rewrite read model tidak direkomendasikan eksplisit dan akan melampaui scope lane.
