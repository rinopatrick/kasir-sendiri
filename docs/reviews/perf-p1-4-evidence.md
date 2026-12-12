# P1-4 evidence — batched fraud finding detail reads

Tanggal pengukuran: 2026-12-12T17:25:26Z
Branch: `perf/fraud-batch-read`
Baseline git sebelum perubahan: `75d8333`

## Metode

Fixture database-layer: 100 findings, 100 reviews (satu per finding), dan 300 sources (tiga per finding); total 500 baris domain tersentuh. SQLite `:memory:` pada Node v26.12.1. Setiap bentuk diwarm-up 10x lalu diukur 100 iterasi.

- **Before:** workload SQL persis pola production lama — query utama `fraud_findings`, lalu untuk setiap finding satu query latest review dan satu query sources.
- **After:** workload production baru — query utama `fraud_findings`, satu query `fraud_finding_reviews WHERE finding_id IN (...) ORDER BY finding_id, id DESC`, dan satu query `fraud_finding_sources WHERE finding_id IN (...) ORDER BY finding_id, source_type, source_id`.
- Jumlah statement dihitung dengan instrumentasi eksekusi `get`/`all` pada SQL yang menyentuh tiga tabel fraud tersebut. Auth, permission, audit write, serialization, dan biaya endpoint tetap tidak dimasukkan karena pengukuran ini khusus database-layer read workload.

## Hasil

| metrik | before | after | delta |
|---|---:|---:|---:|
| SQL statement executions per read | 201 | 3 | -198 (**67x lebih sedikit**) |
| rows domain tersentuh | 500 | 500 | identik |
| p50 database-layer | 9,309 ms | 0,890 ms | **-8,419 ms; 10,46x lebih cepat** |
| p95 database-layer | 22,751 ms | 1,606 ms | **-21,145 ms** |
| min / max | 5,521 / 56,361 ms | 0,793 / 4,981 ms | — |

Output read model tetap byte-identical untuk fixture exactness yang mencakup ordering `detected_at DESC, id DESC`, grouping sources per finding, latest review berdasarkan `id` tertinggi, findings tanpa review, findings tanpa sources, dan findings tanpa keduanya. Audit read event `fraud.read` tetap ditulis; test menghitung tepat satu event baru per list read.

## Verifikasi

- `node --test tests/anti-fraud-read-models.test.ts`: 2/2 pass.
- `npm run verify`: hijau penuh — typecheck pass, exact-money static check pass, 1484/1484 tests pass.

Tidak ada migration baru dan tidak ada keputusan owner tersisa.
