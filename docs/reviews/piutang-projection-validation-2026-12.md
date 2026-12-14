# Validasi Piutang Outstanding Projection — 2026-12

Lane: `perf/projection-validation` (independent validation, read-only terhadap business logic produksi).
Target validasi: merge `6fd5a13` (`perf/piutang-outstanding-projection`, schema v24) dibanding parent before yang benar, `6c5b9cc` (schema v23).

## Ringkasan eksekutif

**Verdict: regresi laten piutang terhadap pertumbuhan `receivable_payment_allocations` TERTUTUP pada dataset 100k-sale.** Read path v24 memakai projection exact minor-unit dan tetap datar saat allocation rows dinaikkan dari 5.001 ke 65.001, sedangkan v23 memakai agregasi allocation global dan memburuk hampir linear.

| probe endpoint, p50 ms | v23 @65.001 alloc | v24 @65.001 alloc | speedup v24 | scaling v23 5k→65k alloc | scaling v24 5k→65k alloc |
|---|---:|---:|---:|---:|---:|
| open-items | 585,851 | 27,685 | **21,2x** | **7,97x lebih lambat** | **datar** (0,94x baseline-nya) |
| customer exposure/aging | 532,358 | 8,626 | **61,7x** | **19,78x lebih lambat** | **datar** (0,89x baseline-nya) |
| reminder digest | 592,808 | 82,685 | **7,17x** | **5,57x lebih lambat** | **datar** (1,06x baseline-nya) |

Pada allocation count awal (5.001 rows), improvement juga sudah terlihat: open-items 73,466 → 29,474 ms (**2,49x**), exposure 26,925 → 9,687 ms (**2,78x**), digest 106,346 → 78,020 ms (**1,36x**). Digest punya ceiling improvement lebih rendah karena response tetap 1.151.492 bytes / 3.408 detail rows; serialisasi dan payload mendominasi setelah bottleneck allocation scan hilang.

Write-path overhead projection **terukur kecil dan menurut saya acceptable pada scale ini**, dengan caveat metodologi di §5:

- insert dokumen piutang langsung: p50 0,202 → 0,460 ms (**+0,258 ms per invoice**, sub-ms; trigger membuat projection row).
- insert allocation langsung: p50 0,243 → 0,184 ms (**tidak ada regresi positif terukur**, selisih masih noise/sub-ms meskipun trigger update projection).
- endpoint sale tetap didominasi biaya posting lain (~300 ms), sehingga overhead projection tidak terlihat sebagai regresi endpoint; credit-minus-cash malah turun, tetapi angka endpoint ini confounded oleh read policy/exposure yang juga menjadi lebih cepat.

Correctness projection juga kuat dalam batas fixture ini: parity pasca-migrasi 8.334/8.334 rows, 0 mismatch/missing/extra; recomputation independen pada database final setelah sale-write probes dan 30.000 pasang allocation netral tetap 8.355/8.355 rows, 0 mismatch/missing/extra.

## 1. Dataset dan provenance

Input bersih adalah copy byte-identical dari database harness scale r2 yang sudah ada:

- sumber: `C:\Users\patri\AppData\Local\Temp\kasir-scale-r2-e01f45fc\scale-rehearsal.sqlite`
- ukuran input: **308.588.544 bytes**
- SHA256 input bersih: `706a05fa25b477aa7f4aeefa11da0d42f6b146f455ad4d200fb4d04af7ed923c`
- `user_version=23`, `fraud_findings=0`
- shape dasar: 10.000 items, 500 customers, **100.002 sale_documents** (100.000 seed + 2 write-probe harness), **8.334 receivable_documents**, 5.001 payment documents, 5.001 allocation rows, 173.906 movements, 523.814 journal lines.

Database sumber dicopy dua kali:

1. `before-v23.sqlite` — dijalankan dari detached worktree `6c5b9cc`; migrasi no-op di v23.
2. `after-v24.sqlite` — dijalankan dari HEAD lane `6fd5a13`; migrasi v23→v24 berjalan **2.525,237 ms**.

Kedua copy dimulai dari byte-image input yang sama dan tidak dipakai ulang dari smoke run; sebelum final run copy direset dari sumber di atas. Database copy final tidak dicommit karena berukuran ratusan MB dan sudah termutasi oleh benchmark; hash finalnya bukan provenance input.

## 2. Metode benchmark

Script: `scripts/scale/piutang-projection-validation.ts`.
Output mentah final:

- `artifacts/piutang-projection-validation-2026-12/before-v23.json`
- `artifacts/piutang-projection-validation-2026-12/after-v24.json`
- `artifacts/piutang-projection-validation-2026-12/final-projection-recompute.json`

Desain pengukuran:

1. Endpoint HTTP loopback dengan owner probe yang diprovision langsung untuk benchmark; 3 warmup + 30 iterasi terukur.
2. Direct service read di proses yang sama untuk memisahkan query/service dari HTTP+serialisasi.
3. Endpoint yang diukur:
   - `GET /api/piutang/open-items?asOfDate=2026-03-30`
   - `GET /api/piutang/customers/cust_scale_0029/exposure?asOfDate=2026-03-30` (probe aging/exposure)
   - `GET /api/piutang/reminders/digest?locationId=1`
4. Allocation growth menggunakan pasangan netral `payment` + `reversal` untuk invoice outstanding. Setiap “pair” menambah 2 allocation rows; amount/status net tetap. Target kumulatif: 0, 5.000, 15.000, 30.000 pairs sehingga total allocation rows menjadi 5.001, 15.001, 35.001, 65.001. Rows journal/payment fixture adalah shell minimal pada copy benchmark untuk membuat allocation rows valid secara foreign key, bukan posting operasional production.
5. Write endpoint diukur interleaved: cash sale sebagai kontrol posting ordinary, lalu mixed cash+`customer_credit` dengan cart/item yang sama. 1 warmup pair + 20 pair terukur. Item probe `9440` dipilih karena stok besar dan historical unit cost integer, supaya repeated exact-sale tidak menabrak fragilitas exact-cost legacy yang orthogonal (lihat §7).
6. Microbenchmark SQL direct insert: 200 iterasi insert receivable document dan payment allocation dalam transaksi rollback-per-sample, untuk mengisolasi trigger/projection maintenance dari biaya endpoint penuh.
7. `EXPLAIN QUERY PLAN` diambil pada akhir run.
8. Parity projection dihitung dengan recomputation eksplisit dari `receivable_documents`, `receivable_payment_allocations`, `receivable_payment_documents`, dan `receivable_document_cancellations` — bukan membaca compatibility view `receivable_outstanding_derived` (di v24 view itu memang passthrough projection).

## 3. Read scaling terhadap allocation growth

### Endpoint p50 ms (30 iterasi)

| neutral pairs | allocation rows | open-items v23 | open-items v24 | exposure v23 | exposure v24 | digest v23 | digest v24 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 5.001 | 73,466 | **29,474** | 26,925 | **9,687** | 106,346 | **78,020** |
| 5.000 | 15.001 | 98,031 | **25,538** | 48,037 | **12,578** | 122,985 | **85,739** |
| 15.000 | 35.001 | 303,860 | **24,775** | 254,105 | **8,583** | 335,236 | **86,161** |
| 30.000 | 65.001 | 585,851 | **27,685** | 532,358 | **8,626** | 592,808 | **82,685** |

### Direct service p50 ms (30 iterasi)

| neutral pairs | allocation rows | open service v23 | open service v24 | exposure service v23 | exposure service v24 | reminder source v23 | reminder source v24 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 5.001 | 61,109 | **14,269** | 15,583 | **1,108** | 71,711 | **50,861** |
| 5.000 | 15.001 | 95,732 | **14,277** | 50,629 | **1,435** | 91,241 | **65,881** |
| 15.000 | 35.001 | 291,020 | **17,302** | 237,243 | **1,592** | 296,734 | **69,656** |
| 30.000 | 65.001 | 583,018 | **13,381** | 528,183 | **1,223** | 618,776 | **66,608** |

Interpretasi:

1. v23 menunjukkan regresi laten persis seperti prediksi P1-3: cost tumbuh dengan total allocation rows walaupun row count response konstan.
2. v24 datar terhadap 13x pertumbuhan allocation rows. Variasi kecil antar stage adalah noise/payload/cache, bukan tren.
3. Direct exposure v24 turun ke ~1–2 ms karena customer+due covering index plus projection lookup; ini menghilangkan aggregation scan secara menyeluruh.
4. Digest tetap ~80 ms endpoint dan ~50–70 ms service di v24 karena digest mengembalikan 3.408 rows/1,15 MB. Ia tetap 7x lebih cepat daripada v23 pada allocation count tertinggi, tetapi payload/serialization adalah bottleneck berikutnya, bukan projection.

Caveat fixture: response open-items berubah dari 238.601 bytes pada stage 0 menjadi 245.729 bytes pada stage allocation-growth (rows tetap 500). Ini artefak fixture netral/metadata pembayaran, bukan perbedaan before/after; pada setiap stage before dan after melihat bytes yang sama. Karena bytes stabil lintas stage 5k–65k, tren scaling tetap valid.

## 4. Query-plan evidence

v23 pada akhir benchmark masih menunjukkan mekanisme regresi laten:

```text
MATERIALIZE allocation_totals
SCAN pa USING INDEX receivable_payment_allocations_receivable_idx
SEARCH pd USING INDEX sqlite_autoindex_receivable_payment_documents_1 (id=?)
...
BLOOM FILTER ON at (receivable_id=?)
SEARCH at USING AUTOMATIC COVERING INDEX (receivable_id=?) LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY        -- open-items
```

v24 tidak lagi memiliki `MATERIALIZE allocation_totals`, automatic covering index, atau allocation scan. Contoh plan utama:

```text
-- open-items
SEARCH rd USING INDEX receivable_documents_origin_due_id_idx (origin_location_id=?)
SEARCH rod USING INDEX sqlite_autoindex_receivable_outstanding_projection_1 (receivable_id=?)

-- customer exposure/aging
SEARCH rd USING COVERING INDEX receivable_documents_customer_due_id_idx (customer_id=?)
SEARCH rod USING INDEX sqlite_autoindex_receivable_outstanding_projection_1 (receivable_id=?)

-- reminder digest
SEARCH rd USING INDEX receivable_documents_origin_due_id_idx (origin_location_id=?)
SEARCH receivable_outstanding_projection USING INDEX sqlite_autoindex_receivable_outstanding_projection_1 (receivable_id=?)
```

Catatan penting: migration v24 juga mengubah/menambah index due-date (`receivable_documents_origin_due_id_idx`, `receivable_documents_customer_due_id_idx`). Karena before/after diukur pada merge utuh, improvement yang dilaporkan adalah untuk **merged change sebagai satu paket** (projection + index + read-model switch), bukan isolasi murni projection table saja.

## 5. Write-path cost

### Endpoint sale interleaved (20 pair terukur)

| metric p50 / p95 / mean ms | cash v23 | cash v24 | mixed credit v23 | mixed credit v24 | paired credit-cash v23 | paired credit-cash v24 |
|---|---:|---:|---:|---:|---:|---:|
| latency | 304,839 / 463,730 / 346,414 | 315,732 / 474,241 / 351,256 | 332,624 / 556,704 / 378,835 | 320,873 / 573,702 / 361,160 | +24,356 / +136,857 / +32,421 | +2,431 / +264,858 / +9,904 |

Interpretasi hati-hati:

1. Endpoint cash tidak berubah material (p50 +10,9 ms di v24, mean +4,8 ms) dan distribusinya noisy; tidak ada bukti regresi write endpoint yang besar.
2. Delta credit-minus-cash turun dari p50 +24,356 ms ke +2,431 ms. Ini **bukan bukti bahwa maintenance projection gratis**, karena credit sale juga membaca policy/exposure customer — read tersebut jauh lebih cepat di v24. Endpoint-level delta karena itu confounded.
3. Endpoint sale ~300 ms didominasi komponen posting lain (movement, journal/accounting, audit, fraud evidence, HTTP/service orchestration), jauh di atas trigger cost sub-ms.

### Microbench direct SQL insert (200 iterasi)

| primitive p50 / p95 / mean ms | v23 | v24 | delta v24-v23 |
|---|---:|---:|---:|
| insert `receivable_documents` | 0,202 / 0,307 / 0,219 | 0,460 / 0,593 / 0,477 | **+0,258 / +0,286 / +0,258** |
| insert `receivable_payment_allocations` | 0,243 / 0,402 / 0,257 | 0,184 / 0,306 / 0,211 | **-0,059 / -0,096 / -0,046** |

Ini adalah isolasi terbaik untuk cost trigger:

- Dokumen piutang baru membayar trigger insert projection row: sekitar **+0,26 ms p50** pada database ini.
- Allocation insert tidak menunjukkan overhead positif terukur; update projection adalah single primary-key row update dan selisihnya berada di noise sub-ms. Angka v24 yang lebih cepat tidak boleh dibaca sebagai improvement kausal yang pasti, tetapi cukup untuk menyimpulkan tidak ada regresi allocation-write besar.
- Dengan overhead invoice sub-ms dan tidak ada regresi endpoint yang besar, write-overhead projection **acceptable** untuk benefit read 7–62x pada allocation count tinggi.

## 6. Correctness/parity projection

Pasca migrasi v24 sebelum benchmark writes/growth:

- projection rows 8.334, receivable rows 8.334
- mismatched/missing/extra rows: 0/0/0

Setelah seluruh benchmark v24 (21 credit sale probe sehingga receivable rows menjadi 8.355, plus 30.000 neutral payment/reversal pairs sehingga allocations menjadi 65.001), recomputation independen dari base ledger tetap:

- expected rows 8.355, projection rows 8.355
- mismatched/missing/extra rows: 0/0/0

Ini bukan bukti universal untuk semua edge case production (misalnya cancellation/backdating/void yang tidak dimutasi fixture ini), tetapi untuk backfill migration, sale-credit inserts, payment allocation inserts, dan reversal allocation inserts pada dataset besar, parity exact minor-unit terjaga.

## 7. Temuan orthogonal selama harness hardening

Percobaan awal memakai item `6678` gagal setelah beberapa repeated exact sale dengan `exact inventory cost evidence unavailable`. Investigasi menunjukkan movement sale awal menyimpan `unit_cost_minor=997362`, tetapi setelah beberapa penjualan legacy moving-average `unit_cost` drift menjadi `9973.619999999999` dan exact evidence menjadi NULL; exact sale berikutnya gagal. Ini orthogonal terhadap projection piutang dan terjadi pada parent v23, tetapi dapat menjadi isu exact-money tersendiri.

Untuk menghindari confounder ini, benchmark final memakai item `9440` yang historical unit cost-nya integer (9.960). Ini adalah adaptasi harness, bukan perubahan produksi. Rekomendasi follow-up di luar lane ini: investigasi exact-cost derivation untuk repeated sale atas cost desimal non-integer.

Beberapa artefak harness juga diperbaiki di script final:

- koneksi HTTP memakai `agent: false` agar keep-alive socket tidak direuse setelah probe sinkron panjang;
- fixture allocation-growth memilih invoice berdasarkan outstanding positif sehingga invoice yang sama dapat menerima pasangan netral berulang tanpa mengubah net outstanding;
- copy benchmark direset dari source image sebelum final run.

## 8. Caveats

1. Pengukuran dilakukan pada satu mesin Windows/loopback, Node v26.12.1, SQLite lokal. Angka absolut tidak portable; yang kuat adalah perbandingan before/after pada copy input identik dan bentuk scaling.
2. Iterasi endpoint write hanya 20 pair karena setiap sale sangat mahal (~300 ms) dan bermutasi; p95 write noisy. Kesimpulan write-overhead terutama bertumpu pada microbench direct insert.
3. Fixture allocation-growth sintetis: payment/reversal pairs netral, bukan pola payment operasional nyata. Ini sengaja mengisolasi allocation-count scan cost, tetapi tidak menguji distribution skew atau backdating.
4. Semua angka adalah untuk merged change utuh; index migration ikut berubah, jadi attribution tidak murni ke projection table.
5. Digest masih berat karena contract detail rows besar. Improvement digest bukan bukti bahwa endpoint sudah “cepat”; hanya bukti allocation-growth regression hilang.
6. Cancellation paths tidak digrowthkan; parity cancellation hanya tercakup sejauh data seed awal.

## 9. Verdict akhir

1. **Regresi laten allocation-growth: TERTUTUP.** v23 naik dari ~73 ms ke ~586 ms untuk open-items dan dari ~27 ms ke ~532 ms untuk exposure saat allocations 5k→65k; v24 tetap ~25–29 ms dan ~9–13 ms.
2. **Improvement klaim projection: TERBUKTI sebagai paket merge.** Read path tidak lagi mematerialisasi allocation_totals dan menggunakan projection lookup.
3. **Write overhead: ADA tetapi kecil/acceptable pada pengukuran ini.** Cost paling jelas adalah ~0,26 ms p50 tambahan untuk insert invoice; allocation-write tidak menunjukkan regresi positif terukur. Endpoint sale tidak memperlihatkan regresi material yang dapat diatribusikan ke projection.
4. **Correctness parity: PASS pada fixture ini**, termasuk recomputation independen setelah growth/write mutation.
5. **Rekomendasi:** lanjutkan projection. Prioritas berikutnya bukan allocation scan lagi, melainkan (a) reduksi payload/detail digest, (b) investigasi orthogonal exact-cost drift, dan (c) coverage parity untuk cancellation/backdated operational edge cases.
