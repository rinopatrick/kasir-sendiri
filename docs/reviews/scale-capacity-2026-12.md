# Scale/Capacity Audit Frozen HEAD — 2026-12

Audit lane: `x/audit-scale-capacity`  
Sifat audit: **read-only terhadap implementation**; `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah.  
Evidence utama: [`ops/scale-capacity-2026-12/evidence/capacity-measurements.json`](../../ops/scale-capacity-2026-12/evidence/capacity-measurements.json)

## Ringkasan eksekutif

1. **Frozen HEAD masih berfungsi sampai fixture 500.000 sales / 1,37 GiB SQLite.** Tidak ada crash server, error read endpoint, atau kehabisan resource pada run loopback ini. Ini membuktikan kapasitas storage/query minimum jauh di atas rehearsal 100k, tetapi bukan berarti seluruh workflow layak operasional tanpa optimasi.
2. **Titik melambat pertama untuk toko multi-tahun bukan bootstrap atau kartu stok, melainkan laporan accounting full-range dan export/digest piutang.** Pada 500k sales, trial balance p50 **6,28 detik** dan income statement p50 **2,78 detik**; open-items export p50 **831 ms** dengan payload **2,76 MB**, reminder digest p50 **734 ms**.
3. **Bootstrap terdegradasi nyata walaupun payload tetap ±3,49 MB**: p50 naik dari **211 ms** pada 50k menjadi **528 ms** pada 500k. Penyebab utama yang terukur adalah `listTransfers()` yang melakukan **full `SCAN movements`** hanya untuk mengambil ±1.000 baris transfer; primitive scan ini naik **44 ms → 293 ms**.
4. **Workflow per-lokasi yang sudah ter-index masih kuat.** Open-items first page untuk device location-bound tetap sekitar **31–35 ms** pada 500k; kartu stok tetap **±4 ms** pada distribusi item uniform. Namun query hipotetis multi-location/all-location tanpa index ordering yang cocok naik menjadi **1,94 detik** karena `USE TEMP B-TREE FOR ORDER BY`.
5. **Temuan correctness/availability P0 pada write path exact sale:** write dapat **self-poison** pada schema transisi exact-money. Setelah empat sale berhasil pada fixture 100k dan 500k, sale kelima gagal HTTP 400 `validation/invalid request`; probe langsung membuktikan error domain `exact inventory cost evidence unavailable`. Ini bukan regression ukuran data semata, tetapi probabilitasnya muncul setelah beberapa write pada item dengan moving-average cost yang tidak dapat direpresentasikan tepat di kolom legacy REAL. Temuan ini didokumentasikan, tidak difix, sesuai freeze.
6. **Memory server tidak menunjukkan growth eksplosif terhadap ukuran database.** Working set setelah bootstrap sekitar **270 MiB** pada semua skala; steady-state 8 round berakhir **201–276 MiB** tergantung skala. Ada slope positif kecil pada beberapa run, tetapi sample terlalu sedikit dan GC/working-set noise besar; audit ini **tidak** mengklaim leak.

## Metodologi fixture disposable

Fixture dibuat oleh [`ops/scale-capacity-2026-12/generate-fixture.ts`](../../ops/scale-capacity-2026-12/generate-fixture.ts). File `.sqlite` besar sengaja disposable dan tidak dimasukkan ke commit melalui [`ops/scale-capacity-2026-12/.gitignore`](../../ops/scale-capacity-2026-12/.gitignore). Hash dataset memakai `computeScaleDatasetHash` sehingga auth/device/session measurement yang ditambahkan setelah seed tidak ikut dalam digest.

| sales fixture | hari profile | movements | journal entries | journal lines | receivable docs | cash sessions | DB size | dataset hash SHA-256 |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 50.000 | 143 | 103.013 | 52.653 | 277.029 | 4.166 | 429 | 159,0 MiB | `9d51a2e6b2541fe70cb44e6e7ff4e35a2be50275071c51c04d1051a22b5f28cd` |
| 100.000 | 120* | 173.895 | 105.153 | 523.793 | 8.333 | 360 | 293,9 MiB | `49e67a6d0c189bca7271937d550a8ffd6a45dd5fef44260ae4a56f4a7c892b6a` |
| 250.000 | 714 | 385.575 | 262.653 | 1.262.153 | 20.833 | 2.142 | 711,5 MiB | `b334442973c632480e2a1dfc2a39c162f0fd0c45ffd0f2e54d93daeb5e9e1437` |
| 500.000 | 1.429 | 739.973 | 525.153 | 2.495.949 | 41.666 | 4.287 | 1.401,5 MiB | `9d99fe74076e615fd84e937df49f750f362a59b6460b3b9d49b73372c97c2549` |

\* Fixture 100k adalah copy byte-stable dari baseline production-scale sebelumnya, lalu diberi identity measurement; profile-nya tetap 120 hari, bukan extrapolasi 286 hari seperti rumus ±350 sales/day. Volume row tetap valid untuk degradation curve, tetapi distribusi due-date/cash-session pada titik 100k tidak sebanding persis dengan fixture generated 250k/500k.

Semua fixture memakai 10.000 items, 500 customers, 3 locations, credit sale tiap sale ke-12, 3 opname sessions, 50 opname lines/session, dan 1.000 transfer pairs. Fixture generation adalah deterministic-seeded tetapi mahal; waktu preparation terukur: 97,3 detik untuk 50k, 444,6 detik untuk 250k, dan 896,9 detik untuk 500k pada mesin audit. 100k direuse dari fixture baseline dalam 25,0 detik.

## Metode pengukuran

Harness: [`ops/scale-capacity-2026-12/measure-capacity.ts`](../../ops/scale-capacity-2026-12/measure-capacity.ts).

- Server implementation frozen diluncurkan sebagai child process `node src/server/index.ts` terhadap copy runtime tiap fixture.
- Measurement identity disposable dimasukkan ke copy fixture, bukan ke implementation.
- Endpoint warmup 1x; light endpoint 9 sample, heavy report 5 sample, export 3 sample, sale write maksimum 7 sample setelah warmup, memory 8 round.
- Latency adalah wall-time HTTP loopback di satu Windows workstation: Node `v26.12.1`, 32 logical CPUs AMD Ryzen AI MAX+ 395, RAM total ±55,6 GB.
- Query primitive dijalankan langsung pada copy SQLite read-only setelah server dimatikan; ini memisahkan biaya SQL dasar dari HTTP/serialization, tetapi cache state-nya tidak identik dengan endpoint.
- Angka absolut tidak portable. Yang harus dibaca adalah bentuk kurva dan query-plan evidence dalam satu run/mesin/fixture.
- `implementationSurfaceStatus` di evidence kosong: tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` selama pengukuran.

Catatan scope piutang: measurement device ter-enroll di location 1. Karena `scopedLocations()` memakai `actor.locationId` bila tidak ada filter eksplisit, endpoint `/api/piutang/open-items` tanpa `originLocationId` dan endpoint dengan `originLocationId=1` pada dasarnya mengukur scope location-1 yang sama. Query SQL all-locations di evidence adalah **model risiko owner/backoffice multi-location**, bukan path yang benar-benar dieksekusi measurement device ini.

## Degradation curve endpoint

### Endpoint operasional ringan

| endpoint, warm p50 | 50k | 100k | 250k | 500k | interpretasi |
|---|---:|---:|---:|---:|---|
| `GET /api/bootstrap` | 210,9 ms | 246,6 ms | 361,2 ms | **528,4 ms** | degradasi 2,51x walau payload konstan ±3,49 MB |
| open-items first page scope device | 14,9 ms | 24,3 ms | 33,6 ms | **31,1 ms** | tetap interaktif untuk location-bound scope |
| open-items first page `originLocationId=1` | 15,9 ms | 21,4 ms | 35,3 ms | **34,8 ms** | sama; harness location-bound |
| `GET /api/items/5000/movements?view=kartu-stok&locationId=1` | 2,6 ms | 3,4 ms | 4,6 ms | **3,9 ms** | masih kuat pada distribusi uniform |

Nilai p95 mengikuti arah yang sama: bootstrap 566,8 ms pada 500k; open-items location-1 43,9 ms; kartu stok 5,0 ms. Kartu stok tidak menunjukkan lonjakan karena fixture menyebarkan sales hampir uniform ke 10.000 item; ini bukan jaminan untuk satu SKU sangat panas.

### Endpoint berat/unbounded

| endpoint, warm p50 (p95) | 50k | 100k | 250k | 500k |
|---|---:|---:|---:|---:|
| open-items export CSV | 36,8 ms (36,9) | 124,3 ms (131,0) | 462,0 ms (469,6) | **831,3 ms (1.047,9)** |
| reminder digest | 32,0 ms (36,7) | 94,7 ms (112,4) | 332,6 ms (406,8) | **734,0 ms (778,6)** |
| trial balance full-range | 599,2 ms (624,8) | 1.495,8 ms (1.618,7) | 3.595,2 ms (3.906,1) | **6.280,3 ms (6.736,0)** |
| income statement full-range | 241,4 ms (266,3) | 603,7 ms (866,8) | 1.398,4 ms (1.504,9) | **2.783,8 ms (2.841,4)** |

Payload export CSV naik dari 269 KB pada 50k menjadi **2,76 MB** pada 500k. Payload reminder digest berada di kisaran 0,68–1,80 MB; tidak linear sempurna karena fixture besar mempunyai rentang tanggal multi-tahun dan digest memfilter bucket terhadap business date saat run. Biaya database tetap membaca open items sebelum filtering JS, sehingga latency tetap indikator risiko valid.

## SQL primitive dan query plan

| primitive SQL, p50 | 50k | 100k | 250k | 500k | plan evidence |
|---|---:|---:|---:|---:|---|
| bootstrap stock projection | 20,2 ms | 19,8 ms | 21,6 ms | 24,2 ms | `SCAN stock_balance_projection` — full scan 30k rows tetap |
| open-items first page, model all locations | 17,5 ms | 84,3 ms | 532,0 ms | **1.944,6 ms** | `SEARCH rd USING INDEX receivable_documents_origin_idx` + `USE TEMP B-TREE FOR ORDER BY` |
| open-items first page, location 1 | 4,7 ms | 10,4 ms | 22,9 ms | **32,1 ms** | `SEARCH rd USING INDEX receivable_documents_origin_due_id_idx`; tidak ada temp sort |
| kartu stok item hot path | 0,084 ms | 0,094 ms | 0,263 ms | **0,655 ms** | `SEARCH m USING INDEX movements_item_id_idx` |
| trial balance aggregate | 597,6 ms | 1.446,5 ms | 3.086,1 ms | **9.158,5 ms** | `SCAN l USING INDEX accounting_journal_lines_account_idx` + lookup entries PK |
| income statement aggregate | 237,4 ms | 578,6 ms | 1.453,9 ms | **3.314,5 ms** | scan account + `accounting_journal_lines_account_idx` |

Perbedaan endpoint vs primitive pada trial/income di 500k terutama cache/run-order; keduanya tetap menunjukkan scaling linear-multi-detik. Yang penting bukan angka absolut primitive, melainkan query shape: laporan full-range memang membaca hampir seluruh journal lines.

### Bootstrap: transfer scan adalah sumber degradasi dominan yang teridentifikasi

`GET /api/bootstrap` memuat items, stock projection, dan transfers. `stock_balance_projection` relatif konstan (20–24 ms), sedangkan payload bootstrap juga konstan. Supplemental evidence [`bootstrap-transfer-scan-evidence.json`](../../ops/scale-capacity-2026-12/evidence/bootstrap-transfer-scan-evidence.json) mengukur query production-shaped `listTransfers()`:

| sales | movements total | transfer rows returned | p50 full query | plan |
|---:|---:|---:|---:|---|
| 50k | 103.013 | 1.000 | 44,2 ms | `SCAN movements` |
| 100k | 173.895 | 1.000 | 71,6 ms | `SCAN movements` |
| 250k | 385.575 | 1.000 | 151,1 ms | `SCAN movements` |
| 500k | 739.973 | 1.000 | **293,1 ms** | `SCAN movements` |

Tidak ada index pada `movements(type, ...)`, sehingga pertumbuhan sales memperbesar scan walaupun jumlah transfer yang dikembalikan tetap. Pada 500k scan ini menyumbang sekitar separuh latency bootstrap. Ini adalah trigger optimasi paling jelas untuk bootstrap.

## Write path exact cash sale: hard finding

### Hasil terukur

| scale | hasil write loop | p50 sample sukses | catatan |
|---:|---|---:|---|
| 50k | 8 x HTTP 201 | 71,9 ms | tidak ada failure dalam 7 sample |
| 100k | 4 x HTTP 201, lalu HTTP 400 pada iterasi ke-4 | 112,9 ms (n=3) | measurement ter-censor oleh hard failure |
| 250k | 8 x HTTP 201 | 140,6 ms | tidak ada failure dalam 7 sample |
| 500k | 4 x HTTP 201, lalu HTTP 400 pada iterasi ke-4 | 434,4 ms (n=3) | measurement ter-censor oleh hard failure |

Karena failure menghentikan loop, latency write 100k/500k **tidak boleh** dibaca sebagai benchmark write normal yang lengkap. Angka 500k tetap menunjukkan write menjadi mahal pada data besar, tetapi kesimpulan utama adalah hard availability failure.

### Root cause evidence (didokumentasikan, tidak difix)

Evidence langsung: [`sale-write-failure-evidence.json`](../../ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json).

Pada kedua runtime disposable 100k dan 500k:

- sale measurement ke-4 menulis movement dengan `unit_cost` legacy REAL yang tidak round-trip tepat ke minor units:
  - 100k: `unit_cost = 9973.619999999999`, `unit_cost_minor = NULL`;
  - 500k: `unit_cost = 9069.199999999999`, `unit_cost_minor = NULL`.
- Probe direct memanggil `postExactSaleDocument` pada copy runtime yang sama dan gagal dengan `Error: exact inventory cost evidence unavailable`.
- HTTP route mensanitasi error ini menjadi `400 {"error":"invalid request","code":"validation"}`.

Interpretasi teknis: pada schema transisi exact-money, exact sale tetap menulis compatibility REAL cost. Cost tersebut dihitung lewat aggregate floating-point legacy. Bila binary floating artifact menghasilkan lebih dari dua digit minor-signifikan, dual-write/exact evidence tidak dapat mengisi `unit_cost_minor`. Sale berikutnya untuk item itu mendeteksi movement bercost legacy tanpa exact counterpart dan fail-closed. Dengan demikian satu row dirty membuat item tidak bisa dijual lagi lewat exact path sampai data exact cost dibackfill/direpair atau migration retirement mengubah authority.

Ini adalah **implementation bug/kapasitas fungsional P0**, bukan sekadar degradation curve. Ia data-dependent: 50k/250k tidak gagal karena cost item terpilih kebetulan tetap round-trip tepat, sedangkan 100k/500k gagal setelah pola cost tertentu. Semakin banyak sale per item, semakin besar peluang moving-average legacy memasuki representasi tidak tepat. Sesuai batasan lane, tidak ada fix yang dilakukan.

## Memory behavior

| scale | after bootstrap | after export | after reports | steady-state first → last, 8 round | slope nominal |
|---:|---:|---:|---:|---:|---:|
| 50k | 270,8 MiB | 280,9 MiB | 286,6 MiB | 203,6 → 254,6 MiB | +7,27 MiB/round |
| 100k | 269,2 MiB | 277,5 MiB | 282,4 MiB | 229,4 → 275,6 MiB | +6,61 MiB/round |
| 250k | 274,6 MiB | 283,0 MiB | 105,2 MiB* | 189,8 → 212,4 MiB | +3,23 MiB/round |
| 500k | 270,6 MiB | 256,0 MiB | 105,2 MiB* | 191,2 → 201,6 MiB | +1,48 MiB/round |

\* Penurunan setelah reports menunjukkan sampling `WorkingSet64` sangat dipengaruhi GC/page reuse dan bukan alokasi per-endpoint yang bersih. Jangan membaca tabel ini sebagai leak linear. Yang dapat disimpulkan:

- working set awal server ±110 MiB dan setelah bootstrap ±270 MiB hampir tidak berubah antar scale;
- payload bootstrap ±3,5 MB dan katalog/projection 10k/30k rows mendominasi memory baseline lebih daripada ukuran sales history;
- export/digest multi-MB belum menunjukkan permanent memory growth pada 8 round, tetapi harness tidak memisahkan native page cache, V8 heap, dan GC watermark;
- audit ini sependapat dengan baseline sebelumnya: **tidak cukup evidence untuk menyatakan memory leak**, tetapi memory steady-state perlu diukur lebih panjang bila freeze diangkat.

## Storage growth dan proyeksi multi-tahun

Database bytes per sale turun dari 3.334 bytes/sale pada 50k menjadi ±2.939 bytes/sale pada 500k karena page fill/margin tetap teramortisasi. Extrapolasi kasar main database:

| volume sales | estimasi DB pada density 500k | umur pada 350 sales/day | umur pada 150 sales/day |
|---:|---:|---:|---:|
| 100k | ±0,29 GiB aktual | 0,78 tahun | 1,83 tahun |
| 250k | ±0,70 GiB aktual | 1,96 tahun | 4,56 tahun |
| 500k | ±1,37 GiB aktual | 3,91 tahun | 9,13 tahun |
| 1 juta | ±2,74 GiB proyeksi | 7,83 tahun | 18,3 tahun |

Storage bukan bottleneck utama untuk hardware lokal modern; bahkan 1 juta sales masih orde beberapa GiB. Bottleneck operasional adalah query shape/full scan dan correctness write path, bukan ukuran file itu sendiri. Backup/restore, WAL checkpoint, dan verification time tetap perlu audit terpisah karena cost-nya juga akan linear terhadap file size.

## Capacity envelope frozen HEAD

### Zona hijau: sampai sekitar 100k sales

- Single-location interactive reads masih baik: open-items ±24 ms, kartu stok ±3 ms.
- Bootstrap ±250 ms masih tolerable walaupun sudah ada transfer-scan cost.
- Trial balance sudah ±1,5 detik full-range; untuk month-end occasional use masih dapat diterima, tetapi tidak cocok untuk interaksi repeated/exploratory.
- P0 exact-sale cost-evidence failure **tidak terikat pada threshold scale**; zona hijau hanya berlaku untuk read/report capacity, bukan jaminan write correctness.

### Zona kuning: ±100k–250k sales

- Bootstrap melewati ±350 ms pada 250k.
- Export/digest piutang memasuki 330–460 ms dan akan terus memburuk.
- Trial balance ±3,6 detik dan income statement ±1,4 detik. Ini adalah titik di mana toko multi-tahun high-volume akan mulai merasakan laporan “lama” secara operasional.
- Model all-location open-items primitive sudah ±532 ms pada 250k.
- Rekomendasi: mulai siapkan reporting projection dan bootstrap transfer index/projection **sebelum** melewati zona ini, bukan setelah 500k.

### Zona merah: mendekati 500k sales / ±4 tahun high-volume

- Bootstrap p50 ±528 ms; lebih dari separuh biaya dapat dijelaskan oleh full movements scan untuk transfer.
- Open-items export ±0,8–1,0 detik dengan payload 2,76 MB; reminder digest ±0,73 detik.
- Trial balance ±6,3 detik, income statement ±2,8 detik.
- Model all-location open-items primitive ±1,94 detik karena temp B-tree sort.
- Write exact cash pada item terdampak dapat berhenti total setelah row cost exact evidence menjadi dirty; latency sebelum failure juga naik menjadi ratusan ms pada fixture besar.

Dengan demikian, “kapasitas maksimum” frozen HEAD bukan satu angka sales. Secara storage/read server masih hidup di 500k+, tetapi **capacity envelope operasional yang aman tanpa optimasi berada sekitar 100k–250k sales**, tergantung toleransi laporan dan apakah owner memakai aggregation multi-location. Untuk write path exact sale, hard bug di atas harus dianggap blocker independen dari angka sales.

## Rekomendasi optimasi dan trigger points

### P0 — exact inventory cost evidence self-poisoning

Trigger: sudah terbukti pada frozen HEAD; tidak perlu menunggu volume tertentu.

Rekomendasi dokumentatif untuk lane implementation/migration berikutnya:

1. Tambahkan preflight/deteksi production sebelum cutover exact-only: cari `movements WHERE unit_cost IS NOT NULL AND (qty_scaled IS NULL OR unit_cost_minor IS NULL)`.
2. Sediakan backfill/repair exact cost evidence yang deterministic dan audited sebelum migration retirement; jangan hanya mengandalkan dual-write baru.
3. Hindari menghitung compatibility REAL cost dari floating aggregate ketika exact integer ratio sudah tersedia; compatibility write harus berasal dari exact authority atau dibulatkan dengan aturan eksplisit.
4. Error evidence-inconsistency internal sebaiknya tidak disamakan dengan caller validation 400 tanpa distinguishing signal; minimal observability/runbook harus dapat membedakan dirty migration state dari input cashier salah.

### P1 — laporan accounting multi-tahun

Trigger: trial balance full-range >1,5 detik (sudah tercapai sekitar 100k) atau sebelum 250k sales.

Rekomendasi:

1. Bangun materialized daily/monthly account-balance projection dengan backfill validation. Index tambahan saja tidak dapat menghilangkan full scan untuk laporan full-range.
2. Untuk range pendek, evaluasi composite index yang memungkinkan filtering tanggal di entries sebelum join lines; tetapi ini bukan solusi untuk full-range multi-tahun.
3. Ukur ulang dengan fixture 250k/500k setelah perubahan; target awal yang masuk akal adalah laporan month-end full-range sub-second atau mendekati independent-of-sales setelah projection ada.

### P1 — bootstrap transfer scan

Trigger: bootstrap p50 >300 ms (tercapai antara 100k dan 250k) atau sebelum rollout multi-year.

Rekomendasi:

1. Hindari `SCAN movements` untuk `type='transfer'`; kandidat index adalah `(type, qty, id)` atau projection/read table khusus transfer. Pilihan harus dibuktikan dengan `EXPLAIN QUERY PLAN` dan fixture 500k.
2. Pertimbangkan paging/lazy loading transfer di bootstrap bila daftar transfer tidak dibutuhkan segera oleh UI.
3. Stock projection scan 30k rows saat ini relatif stabil, tetapi tetap linear terhadap `items × locations`; optimasi transfer tidak boleh menutup mata terhadap catalog growth.

### P2 — piutang export/digest dan aggregation multi-location

Trigger: export/digest >250 ms untuk kasir/owner, atau sebelum credit receivable count puluhan ribu per lokasi.

Rekomendasi:

1. Export CSV harus streaming/chunked atau async job, bukan materialisasi seluruh open items + CSV dalam satu request.
2. Digest sebaiknya memakai aggregate bucket projection atau filtering bucket di SQL, bukan membaca seluruh open items lalu filter di JS.
3. Untuk owner multi-location, redesign read model agar ordering `(due_date,id)` dan filter status/outstanding dapat memakai index/projection. Plan all-locations saat ini memakai `receivable_documents_origin_idx` lalu `TEMP B-TREE`; ini adalah regresi laten yang jelas.
4. Jaga path single-location yang sudah memakai `receivable_documents_origin_due_id_idx`; jangan sampai optimasi aggregate justru menghilangkan keyset pagination per location.

### P3 — kartu stok hot SKU

Trigger: satu item mempunyai puluhan/ratusan ribu movements atau kartu stok p95 >50 ms.

Distribusi fixture uniform membuat path ini tampak sangat baik. Plan saat ini memakai `movements_item_id_idx` dan memfilter sign/location di rows item, bukan composite selective untuk kedua branch. Untuk SKU panas, pertimbangkan query union per branch atau composite index yang sesuai; validasi pada distribusi skewed, bukan fixture uniform.

## Keterbatasan dan non-findings

1. Satu mesin, satu run, loopback HTTP; tidak ada concurrency multi-kasir atau lock contention. Angka write/read adalah single-client serial.
2. Fixture uniform random tidak memodelkan hot SKU, customer credit concentration, seasonal bursts, atau ratio credit yang lebih tinggi dari 1/12.
3. Fixture 100k copy baseline memakai 120 hari, sehingga bentuk kalender tidak konsisten sempurna dengan generated 250k/500k.
4. Memory measurement adalah process working set eksternal, bukan heap profile; slope positif kecil tidak cukup untuk klaim leak.
5. Cold start diukur sekali per scale dan noisy: 1,12 detik (50k), 0,82 detik (100k), 3,93 detik (250k), 6,67 detik (500k). Ini directional saja.
6. Endpoint open-items yang benar-benar diukur adalah location-bound. Risiko all-location ditunjukkan lewat SQL primitive, bukan endpoint production yang dijalankan actor null-location.
7. Tidak ada perubahan implementation, jadi belum ada before/after untuk rekomendasi index/projection mana pun.

## Artifacts dan reproduksi

- Generator fixture: [`ops/scale-capacity-2026-12/generate-fixture.ts`](../../ops/scale-capacity-2026-12/generate-fixture.ts)
- Harness pengukuran: [`ops/scale-capacity-2026-12/measure-capacity.ts`](../../ops/scale-capacity-2026-12/measure-capacity.ts)
- Evidence endpoint/SQL/memory lengkap: [`capacity-measurements.json`](../../ops/scale-capacity-2026-12/evidence/capacity-measurements.json)
- Evidence root-cause write failure: [`sale-write-failure-evidence.json`](../../ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json)
- Evidence bootstrap transfer scan: [`bootstrap-transfer-scan-evidence.json`](../../ops/scale-capacity-2026-12/evidence/bootstrap-transfer-scan-evidence.json)

Reproduksi lokal dari root repo:

```sh
node ops/scale-capacity-2026-12/generate-fixture.ts 50000
node ops/scale-capacity-2026-12/generate-fixture.ts 100000
node ops/scale-capacity-2026-12/generate-fixture.ts 250000
node ops/scale-capacity-2026-12/generate-fixture.ts 500000
node ops/scale-capacity-2026-12/measure-capacity.ts
```

`KASIR_CAPACITY_REUSE_100K` dapat menunjuk fixture baseline 100k byte-stable untuk menghindari regenerate; meta 100k lane ini memakai mode `copied:...base-fixture.sqlite`. Fixture `.sqlite` dan runtime copies tidak untuk dicommit.

## Verifikasi lane

`npm run verify` dijalankan fresh setelah evidence dan review document dibuat:

- exit code **0**;
- `tsc --noEmit` pass;
- `node scripts/check-exact-money-static.ts` pass dengan output baseline-debt warnings yang sudah ada di frozen implementation, tanpa new violation yang menggagalkan gate;
- `node --test tests/*.test.ts`: **1.870 pass / 0 fail / 0 skipped**, duration **76.445,804 ms**.

Verify ini memvalidasi frozen implementation surface plus harness ops TypeScript yang ditambahkan; ia tidak memperbaiki bug exact-sale yang didokumentasikan di review ini.
