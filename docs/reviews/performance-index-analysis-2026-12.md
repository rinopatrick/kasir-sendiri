# Analisis Performance Index & Read Query — 2026-12

Tanggal analisis: 2026-12-11  
Branch: `docs/performance-index-analysis`  
Sifat: read-only analysis lane. Tidak ada perubahan schema/kode produksi; semua database hasil seed dan eksperimen index dibuat sebagai copy di `%TEMP%`.

## Ringkasan eksekutif

Dataset production-scale berhasil dibangun ulang memakai harness repo (`scripts/scale/seed-production-scale.ts`) dengan hash `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`: 10.000 item, 100.000 dokumen penjualan, 173.895 movement, 8.333 dokumen piutang, 105.153 journal entry, 523.793 journal line; database 280,7 MB. Pengukuran endpoint dilakukan pada copy post-write rehearsal (ditambah fraud fixture), bukan happy path tunggal: 30 iterasi untuk endpoint ringan dan 15 iterasi untuk report berat. Query primitive/EXPLAIN memakai copy pre-write yang hash-nya persis baseline seed; dua state ini dirinci di metode.

Temuan utama, berurutan berdasarkan dampak:

1. **Report akuntansi adalah bottleneck dominan.** Endpoint trial balance p50 10,06 detik dan income statement p50 5,82 detik pada 523.793 journal lines. Penyebabnya bukan satu index yang hilang saja: service membaca seluruh journal lines ke JavaScript, mengurutkan 523k/242k rows di SQLite, lalu agregasi di memory. Rewrite agregasi ke SQL terukur 5,14x lebih cepat untuk trial balance dan 6,81x untuk income statement pada query primitive.
2. **Bootstrap kasir membawa biaya stock summary yang linear terhadap seluruh movement.** `/api/bootstrap` p50 510,025 ms dan payload 3,49 MB; SQL `movement_stock` sendiri p50 290,152 ms karena dua full scan `movements` plus temp B-tree. Partial covering index yang exact terhadap predicate terukur mempercepat sekitar 1,89x; projection balance ter-materialisasi terukur sekitar 9,43x pada query primitive.
3. **Piutang open-items/aging belum selective.** Open-items mengembalikan sekitar 3.4k rows untuk scope satu lokasi dan reminder digest mengembalikan 1,15 MB setelah membaca semua sekitar 8.3k documents; query memakai index origin yang ada, tetapi view `receivable_outstanding_derived` mematerialisasi agregat seluruh alokasi dan SQLite membuat automatic covering index ad-hoc. Halaman pertama 500 rows terukur sekitar 1,26x lebih cepat di SQLite layer daripada full result scoped, selain memangkas payload/serialization secara besar; rekomendasi utama adalah keyset pagination plus projection outstanding yang dipelihara transaksional.
4. **Fraud findings read model punya N+1 nyata.** Untuk 100 findings yang dikembalikan route, service menjalankan 1 query utama + 200 query detail (latest review dan sources per finding). SQL loop terukur p50 28,894 ms; bentuk batched 3 query p50 1,690 ms, pengurangan 27,204 ms atau 17,10x di database layer. Index yang ada sudah dipakai; masalahnya arsitektur query, bukan index hilang.
5. **Kartu stok sudah relatif sehat untuk item rata-rata.** SQL p50 0,214 ms dan endpoint p50 15,568 ms; index `movements_item_location_idx` benar dipakai. Sisa latency terutama overhead HTTP/auth/serialization, bukan full scan. Index ordering `(item_id,id)` hanya lane hardening untuk item dengan history sangat panjang.

## Metode reproduksi

### Dataset

Dari root repo, dataset dibuat dengan harness yang sudah ada:

```bash
KASIR_SCALE_BENCHMARK_ITERATIONS=25 KASIR_SCALE_BACKUP_DRILL=0 \
  node scripts/scale/run-rehearsal.ts
```

Output harness: `scale-rehearsal.sqlite` dan `scale-rehearsal-report.json` di artifact root temporer. Untuk lane ini database disalin ke `%TEMP%\kasir-perf-analysis\*.sqlite`; tidak ada file database atau script eksperimen yang ditambahkan ke repo.

Profil scale:

| komponen | jumlah |
|---|---:|
| items | 10.000 |
| customers | 500 |
| sale documents | 100.000 |
| sale movements | 141.745 |
| movements total | 173.895 |
| payment allocations sale | 100.000 |
| receivable documents | 8.333 |
| receivable payments | 5.000 |
| journal entries | 105.153 |
| journal lines | 523.793 |
| database pre-write | 280.637.440 bytes |

Environment: Windows, Node.js v26.12.1, SQLite memakai `node:sqlite` untuk endpoint/service dan Python `sqlite3` read-only copy untuk query primitive. Kedua memakai engine SQLite terhadap file copy yang sama.

### Endpoint measurement

Server production-shaped dibangun dari copy database dengan `createServer(db)`; auth session/device copy diarahkan ke secret test yang diketahui. Fraud read-model memakai tambahan 500 synthetic findings, 3 sources per finding, dan 1 review per finding karena seed harness operasional tidak menghasilkan fraud findings. Tambahan ini hanya dibuat di copy untuk mengukur pola read aktual `listFraudFindingsWithLatestReview`.

Dua state copy dipakai secara eksplisit: (a) `probe.sqlite` pre-write untuk EXPLAIN/query primitive, hash persis seed `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`; (b) `endpoint.sqlite` post-write rehearsal + fraud fixture untuk endpoint distribution, hash `dd1765146d7a4340f5376976aa6b1e3326b18153197fa56a8996460fea9fe555` dengan 100.002 sale documents, 173.906 movements, 8.334 receivable documents, dan 523.814 journal lines. Perbedaan post-write kecil (maksimum +21 journal lines dibanding baseline) tetapi dicatat agar angka tidak dicampur seolah-olah satu hash.

Percentile memakai nearest-rank: p50/p95, plus min/mean/max. Endpoint berat dibatasi 15 iterasi karena satu iterasi memang berdetik; endpoint lain 30 iterasi.

### Query-plan dan query primitive

`EXPLAIN QUERY PLAN` dijalankan di copy read-only. Query primitive diwarm-up sekali lalu diukur berulang; query ringan 10–30 iterasi dan report berat 7–8 iterasi pada rerun quiet yang menjadi angka final. Angka query primitive bukan SLA endpoint; gunanya memisahkan biaya SQLite dari overhead auth, permission resolution, JavaScript object mapping, dan JSON serialization.

## Distribusi latency endpoint

| endpoint | iterasi | response bytes | min ms | p50 ms | p95 ms | max ms | mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| `/api/bootstrap` | 30 | 3.488.962 | 437,116 | 510,025 | 578,686 | 595,861 | 509,075 |
| `/api/piutang/open-items?asOfDate=2026-03-30` | 30 | 1.623.172 | 96,322 | 132,315 | 159,302 | 164,161 | 132,576 |
| `/api/piutang/reminders/digest` | 30 | 1.151.137 | 90,081 | 125,178 | 171,360 | 216,917 | 130,593 |
| `/api/items/5000/movements?view=kartu-stok` | 30 | 8.108 | 9,959 | 15,568 | 28,855 | 56,649 | 18,867 |
| `/api/fraud/findings` | 30 | 89.211 | 35,682 | 42,951 | 115,735 | 127,595 | 54,335 |
| `/api/accounting/trial-balance?asOf=2026-03-30` | 15 | 3.806 | 8.287,545 | 10.058,089 | 11.185,851 | 11.185,851 | 9.985,300 |
| `/api/accounting/income-statement?from=2025-12-01&to=2026-03-30` | 15 | 663 | 5.222,277 | 5.824,496 | 12.021,770 | 12.021,770 | 6.846,380 |

Interpretasi:

- `rowsOrBytes` harness lama mencampur rows dan bytes; pada tabel final memakai bytes response agar distribusi payload terlihat.
- Report mengembalikan payload kecil tetapi latency besar. Ini bukti bottleneck CPU/database di server, bukan network payload.
- Fraud endpoint mengembalikan 100 findings dari 500 rows synthetic; latency mencakup audit write `fraud.read` yang memang dilakukan read model.

## Evidence EXPLAIN QUERY PLAN dan index usage

### 1. Trial balance dan income statement

Query production (`src/accounting/read-models.ts::financialLines`) berbentuk join `accounting_journal_lines -> entries -> accounts`, lalu `ORDER BY e.document_date,e.posted_at,e.journal_no,l.line_no`. Plan pada dataset:

```text
SCAN l USING INDEX sqlite_autoindex_accounting_journal_lines_1
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
SEARCH a USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR ORDER BY
```

Artinya:

- seluruh `accounting_journal_lines` dibaca dalam primary-key index order;
- index existing `accounting_journal_lines_account_idx` dan `accounting_journal_lines_location_idx` **tidak dipakai** untuk bentuk query company-wide ini;
- temp B-tree dipakai untuk ordering ratusan ribu rows;
- service kemudian agregasi di JavaScript meski report hanya butuh beberapa puluh account rows.

Penting: route `/api/accounting/trial-balance?asOf=...` meneruskan `asOf`, tetapi `trialBalance()` saat ini hanya membaca `from`/`to`; `asOf` tidak menjadi filter. Dari perspektif performance, query trial balance efektif unbounded dan akan tumbuh terus dengan umur data.

Pengukuran query primitive:

| query | rows dibaca | p50 | p95 | rencana agregasi |
|---|---:|---:|---:|---|
| trial-balance raw lines | 523.793 | 5.184,162 ms | 6.582,185 ms | temp B-tree sort |
| trial-balance SQL aggregate | 8 account rows out | 1.008,499 ms | 1.080,122 ms | `SCAN l USING INDEX accounting_journal_lines_account_idx` |
| income-statement raw lines | 241.895 | 2.585,379 ms | 2.724,119 ms | temp B-tree sort |
| income-statement SQL aggregate | 3 account rows out | 379,910 ms | 452,767 ms | scan account index + filter account type |

Dampak terukur di SQLite layer: **5,14x** untuk trial balance dan **6,81x** untuk income statement. Dampak endpoint seharusnya lebih besar lagi karena rewrite menghilangkan transfer/mapping ratusan ribu rows ke JavaScript, tetapi angka endpoint rewrite belum diimplementasikan di lane ini.

### 2. Kasir product search dan bootstrap: items + movement stock

Product search kasir bukan query SQL per keystroke/scan. `KasirScreen` membaca seluruh `bootstrap.items` lalu menjalankan exact match client-side:

```ts
bootstrap.items.find((candidate) => candidate.sku.toLowerCase() === needle)
```

Konsekuensinya, biaya search berpindah ke dua tempat: (1) `/api/bootstrap` harus mengirim full catalog + stock payload, dan (2) setiap scan exact yang miss/berada di akhir array memindai hingga 10.000 entries di client. Microbenchmark Node terhadap 10.000 rows seed: first-hit p50 0,0003 ms, last-hit p50 1,240 ms, missing-scan p50 1,419 ms/p95 2,053 ms per lookup. Itu masih kecil dibanding 510 ms bootstrap, tetapi linear terhadap ukuran catalog dan dapat dihilangkan dengan `Map` sku-normalized O(1).

`getItems()`:

```text
SCAN items
USE TEMP B-TREE FOR ORDER BY
```

Tidak ada index `items(name)`. Query primitive p50 19,750 ms untuk 10.000 rows. Eksperimen copy dengan:

```sql
CREATE INDEX items_name_idx ON items(name);
```

menghasilkan plan `SCAN items USING INDEX items_name_idx` dan p50 18,957 ms. Perbaikan 1,04x pada query primitive; bukan bottleneck utama bootstrap.

`movement_stock`:

```text
CO-ROUTINE movement_stock
COMPOUND QUERY
  SCAN movements
UNION ALL
  SCAN movements
USE TEMP B-TREE FOR GROUP BY
```

Dua full scan atas 173.895 rows terjadi setiap bootstrap. Query primitive p50 290,152 ms/p95 369,426 ms untuk 30.000 stock rows. SQLite tidak dapat memakai `movements_item_location_idx` karena query agregat global tidak memfilter satu item.

Eksperimen copy:

```sql
CREATE INDEX movements_neg_cover_idx
  ON movements(item_id, from_loc, qty) WHERE qty < 0;
CREATE INDEX movements_pos_cover_idx
  ON movements(item_id, to_loc, qty) WHERE qty > 0;
```

Plan berubah menjadi dua `SCAN movements USING COVERING INDEX`; query primitive turun ke 153,554 ms (p95 169,512 ms), sekitar **1,89x** lebih cepat. Detail penting: partial index dengan predikat tambahan `AND from_loc IS NOT NULL`/`AND to_loc IS NOT NULL` **tidak dipilih planner**; predicate index harus exact terhadap predicate query, bukan mengandalkan CHECK constraint.

Eksperimen projection:

```sql
CREATE TABLE stock_balance_test AS
SELECT item_id, location_id, qty FROM movement_stock;
```

Query 30.000 rows dari projection ini p50 30,783 ms, sekitar **9,43x** lebih cepat dari view baseline. Ini bukan usul tabel ad-hoc tanpa ownership; implementasi production harus projection transaksional yang diupdate bersama movement posting/reversal atau rebuild deterministic.

### 3. Piutang open-items / aging input

Endpoint scope default owner device berada di location 1. Plan scoped:

```text
MATERIALIZE allocation_totals
SCAN pa USING INDEX receivable_payment_allocations_receivable_idx
SEARCH pd USING INDEX sqlite_autoindex_receivable_payment_documents_1 (id=?)
SEARCH rd USING INDEX receivable_documents_origin_idx (origin_location_id=?)
SEARCH c USING INDEX sqlite_autoindex_customers_1 (id=?)
SEARCH rd USING INDEX sqlite_autoindex_receivable_documents_1 (id=?)
SEARCH at USING AUTOMATIC COVERING INDEX (receivable_id=?) LEFT-JOIN
SEARCH rc USING INDEX sqlite_autoindex_receivable_document_cancellations_2 (receivable_id=?) LEFT-JOIN
SEARCH cp USING INDEX sqlite_autoindex_customer_credit_policies_1 (customer_id=?) LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY
```

Observasi:

- `receivable_documents_origin_idx(origin_location_id,document_date)` benar dipakai untuk scope.
- Ordering yang diminta `(due_date,id)` tidak match kolom kedua index (`document_date`), sehingga tetap ada temp B-tree.
- `receivable_outstanding_derived` adalah view. SQLite mematerialisasi `allocation_totals` untuk seluruh allocation dataset, lalu membuat `AUTOMATIC COVERING INDEX` sementara. Index existing `receivable_payment_allocations_receivable_idx` dipakai sebagai scan agregat global, bukan selective lookup.
- Query tidak memakai `LIMIT`; endpoint mengembalikan semua open/partial rows dalam scope.

Pengukuran copy:

| bentuk | rows | p50 | catatan |
|---|---:|---:|---|
| scoped core query, sale-only seed shape | 3.407 | 116,340 ms | view materialization + sort |
| first 500 rows, same core shape | 500 | 92,166 ms | sekitar 1,26x lebih cepat di SQL layer |
| unscoped exact linkage shape | 5.000 | 156,189 ms | semua lokasi; correlated validity EXISTS ada di plan |

`CREATE INDEX receivable_documents_due_id_idx ON receivable_documents(due_date,id)` menghilangkan temp B-tree pada variasi unscoped, tetapi p50 tidak membaik berarti (first-500 scoped p50 tetap 92,166 ms) karena materialisasi outstanding tetap dominan. Index saja bukan solusi utama.

#### Aging/reminder digest: baca semua lokasi lalu filter di JavaScript

Selain endpoint open-items, aging/reminder digest memakai view `receivable_reminder_open_items` melalui query tanpa `WHERE`/`LIMIT`:

```sql
SELECT invoice_id, customer_id, customer_name, location_id, document_date, due_date,
       original_amount_minor, original_amount_unknown, outstanding_amount_minor, status
FROM receivable_reminder_open_items;
```

Plan:

```text
MATERIALIZE allocation_totals
SCAN pa USING INDEX receivable_payment_allocations_receivable_idx
SEARCH pd USING INDEX sqlite_autoindex_receivable_payment_documents_1 (id=?)
SCAN rd
SEARCH c USING INDEX sqlite_autoindex_customers_1 (id=?)
SEARCH rd USING INDEX sqlite_autoindex_receivable_documents_1 (id=?)
SEARCH at USING AUTOMATIC COVERING INDEX (receivable_id=?) LEFT-JOIN
SEARCH rc USING INDEX sqlite_autoindex_receivable_document_cancellations_2 (receivable_id=?) LEFT-JOIN
```

View mengembalikan seluruh 8.333 receivable documents semua lokasi/status pada copy pre-write (8.334 pada copy endpoint post-write); filtering location dan zero-outstanding kemudian terjadi di `buildDigest` JavaScript. Query primitive p50 79,688 ms/p95 114,169 ms. Endpoint `/api/piutang/reminders/digest` p50 125,178 ms/p95 171,360 ms dengan payload 1.151.137 bytes. Jadi masalah aging bukan hanya absence of pagination di open-items: digest juga tidak selective di SQL dan mengirim payload besar.

### 4. Kartu stok

Plan production untuk `/api/items/5000/movements?view=kartu-stok` location 1:

```text
SEARCH m USING INDEX movements_item_location_idx (item_id=?)
SEARCH lf USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH lt USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
SEARCH f USING INTEGER PRIMARY KEY (rowid=?) LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY
```

Index existing hidup dan selective. Pada item benchmark ada 15 rows; query primitive p50 0,214 ms, p95 0,473 ms. Endpoint p50 15,568 ms berarti mayoritas biaya bukan scan SQLite.

Temp B-tree tidak material untuk 15 rows, tetapi menjadi risiko untuk item fast-moving dengan ribuan movement karena index `(item_id,from_loc,to_loc)` tidak meng-order `id`. Lane hardening dapat mengevaluasi:

```sql
CREATE INDEX movements_item_id_idx ON movements(item_id, id);
```

Planner memakai index ini pada bentuk sederhana `WHERE item_id=? ORDER BY id DESC`; validasi tetap wajib pada predicate lokasi OR final.

### 5. Fraud findings read model

Query utama:

```sql
SELECT * FROM fraud_findings
ORDER BY detected_at DESC, id DESC
LIMIT 200;
```

Plan:

```text
SCAN fraud_findings USING INDEX fraud_findings_detected_idx
```

Index existing dipakai dan menghindari sort. Masalahnya service kemudian untuk setiap finding menjalankan satu query latest review dan satu query sources. Dengan limit route 100, ada **1 + 2×100 = 201 SQL statements per request**. Plan detail memakai `fraud_finding_reviews_finding_idx` dan primary-key sources; tidak ada missing index besar. Pola N+1 adalah masalahnya.

Pengukuran copy berisi 500 findings:

| bentuk | p50 | p95 | hasil |
|---|---:|---:|---|
| loop production, 201 statements | 28,894 ms | 85,342 ms | 100 findings diproses |
| batch 3 statements (`IN (...)`) | 1,690 ms | 2,066 ms | 100 reviews + 300 sources dibaca |

Pengurangan database-layer 27,204 ms per request atau **17,10x**. Pengurangan endpoint tidak sebesar rasio ini karena auth, audit write, permission, dan serialization tetap ada, tetapi 27,2 ms adalah komponen latency yang dapat dihilangkan langsung.

## Verifikasi index existing: hidup atau mati

| index existing | status terukur pada query target |
|---|---|
| `movements_item_location_idx(item_id,from_loc,to_loc)` | **dipakai** kartu stok |
| `movements_created_at_idx` | tidak dipakai query target; kartu stok ordering utama `id`, bukan `created_at` |
| `receivable_documents_origin_idx(origin_location_id,document_date)` | **dipakai** scoped piutang, tetapi tidak membantu ordering `due_date,id` |
| `receivable_documents_due_idx(due_date)` | dipakai bentuk unscoped, tetapi tidak cukup untuk ordering `(due_date,id)` dan tidak mengatasi view materialization |
| `receivable_payment_allocations_receivable_idx` | dipakai, tetapi sebagai scan agregat global pada view |
| `fraud_findings_detected_idx` | **dipakai** query list |
| `fraud_finding_reviews_finding_idx` | **dipakai**, tetapi dipanggil 100x per request |
| `accounting_journal_lines_account_idx` | **tidak dipakai** raw report production; baru dipakai setelah query ditulis sebagai aggregate per account |
| `accounting_journal_lines_location_idx` | tidak dipakai company-wide reports karena tidak ada filter location |
| `accounting_journal_document_date_idx` | tidak dipakai report company-wide; trial balance unbounded karena `asOf` tidak menjadi `to` |
| `items(name)` | index tidak ada; full scan + temp B-tree |

Kesimpulan: beberapa index tidak “mati” karena salah definisi universal; mereka tidak dipakai karena bentuk query service tidak memberi planner kesempatan. Menambah index tanpa rewrite report/piutang akan menghasilkan index baru yang juga tidak dipakai.

## Ranked recommendations yang executable

### P0-1 — Rewrite report aggregation ke SQL dan perbaiki batas periode trial balance

1. Petakan `asOf` eksplisit sebagai `to` untuk trial balance, atau ubah contract secara eksplisit; jangan biarkan endpoint tampak bounded tetapi query unbounded.
2. Aggregate di SQL, bukan membawa semua lines ke JS:

```sql
SELECT l.account_id,
       SUM(l.debit_minor) AS debit_minor,
       SUM(l.credit_minor) AS credit_minor
FROM accounting_journal_lines l
JOIN accounting_journal_entries e ON e.id = l.journal_id
WHERE e.document_date <= ?
GROUP BY l.account_id;
```

3. Income statement menambahkan filter account type sebelum grouping.
4. Ordering output dilakukan di level account/report, bukan ordering seluruh journal lines.
5. Index existing `accounting_journal_lines_account_idx` akan menjadi hidup. Untuk scoped/location-heavy reports, evaluasi setelah rewrite:

```sql
CREATE INDEX accounting_journal_lines_location_account_cover_idx
ON accounting_journal_lines(location_id, account_id, journal_id, debit_minor, credit_minor);
```

Jangan membuat composite ini sebelum query final ditulis; buktikan dengan EXPLAIN.

**Impact evidence:** trial raw SQL p50 5.184,162 ms → aggregate p50 1.008,499 ms (**5,14x**); income raw SQL p50 2.585,379 ms → aggregate p50 379,910 ms (**6,81x**). Endpoint saat ini trial/income berdetik; target realistis setelah rewrite adalah orde 1–2 s untuk trial dan sub-detik sampai ±1 s untuk income, tetapi wajib diukur ulang end-to-end.

### P0-2 — Pisahkan stock balance projection dari bootstrap scan penuh

1. Buat projection stock balance authoritative untuk read, dimaintain dalam transaksi yang sama dengan movement posting/reversal, atau rebuild deterministic dengan checksum invariant.
2. Bootstrap membaca projection, bukan view yang meng-scan semua movement dua kali.
3. Mitigation lebih kecil sebelum projection tersedia:

```sql
CREATE INDEX movements_neg_cover_idx
  ON movements(item_id, from_loc, qty) WHERE qty < 0;
CREATE INDEX movements_pos_cover_idx
  ON movements(item_id, to_loc, qty) WHERE qty > 0;
```

4. Tambahkan regression EXPLAIN test karena planner sensitif pada predicate partial index.

**Impact evidence:** `movement_stock` p50 290,152 ms → 153,554 ms dengan covering partial indexes (**±1,89x**); projection table p50 30,783 ms (**±9,43x**). Karena bootstrap juga berisi item catalog, permission resolution, dan serialization, impact endpoint harus diukur ulang; jangan mengklaim rasio query primitive sebagai rasio endpoint.

### P1-3 — Keyset pagination piutang open-items + projection outstanding

1. Tambahkan `limit` maksimum (misalnya 500) dan cursor `(dueDate,invoiceId)`; response menyertakan `nextCursor`.
2. Keyset lanjutan memakai `(rd.due_date, rd.id) > (?, ?)`.
3. Untuk scoped endpoint, evaluasi index ordering:

```sql
CREATE INDEX receivable_documents_origin_due_id_idx
ON receivable_documents(origin_location_id, due_date, id);
```

4. Untuk aging/reminder digest, dorong filter `location_id` dan kondisi outstanding/status ke SQL, atau agregasikan bucket H-7/H-1/due/overdue server-side bila UI tidak butuh semua detail rows.
5. Lane struktural: projection `receivable_outstanding` yang dimaintain saat payment allocation/reversal/cancellation, sehingga status open/partial tidak membutuhkan materialisasi seluruh allocation set setiap request.
6. Perlakukan `AUTOMATIC COVERING INDEX` sebagai sinyal bentuk query/view tidak selective.

**Impact evidence:** scoped full result 3.407 rows p50 116,340 ms; first 500 rows p50 92,166 ms (**±1,26x** di SQL layer). Pagination tetap penting karena endpoint full menghasilkan 1,62 MB dan serialization/client render ikut turun drastis, tetapi pagination saja tidak menyelesaikan materialisasi view. Index due/id juga tidak cukup; projection outstanding adalah perbaikan struktural utama.

### P1-4 — Batch fraud finding detail queries

Setelah query utama, kumpulkan `findingIds` dan jalankan maksimal dua query tambahan:

```sql
SELECT * FROM fraud_finding_reviews
WHERE finding_id IN (/* ids */)
ORDER BY finding_id, id DESC;

SELECT * FROM fraud_finding_sources
WHERE finding_id IN (/* ids */)
ORDER BY finding_id, source_type, source_id;
```

Pilih latest review per finding di JS dan group sources by `finding_id`. Jangan menghapus audit read event; audit adalah semantic requirement.

**Impact evidence:** database-layer p50 28,894 ms → 1,690 ms untuk 100 findings (**17,10x**, pengurangan ±27,204 ms/request). Improvement end-to-end konservatif adalah penurunan sekitar 27 ms dari p50 baseline; sisanya auth/audit/serialization.

### P2-5 — Index kecil catalog dan hardening kartu stok

```sql
CREATE INDEX items_name_idx ON items(name);
CREATE INDEX movements_item_id_idx ON movements(item_id, id);
```

`items_name_idx`: query primitive 19,750 → 18,957 ms (**1,04x**). Ini dalam rentang noise/praktis kecil; jangan jadikan headline optimization. Index hanya layak sebagai hygiene rendah risiko karena stock view lebih dominan. Untuk product search client-side, buat `Map` dari `sku.toLowerCase()` ke item saat bootstrap berubah; worst-case miss p50 1,419 ms menjadi lookup O(1) dan menghilangkan scan linear per input. `movements_item_id_idx` hanya hardening item fast-moving; pada item benchmark SQLite sudah 0,214 ms sehingga user-visible impact kecil.

## Urutan lane implementasi

1. **report-aggregation** — rewrite SQL aggregation + semantic periode trial balance + regression benchmark.
2. **stock-projection** — ownership/write-path projection; fallback partial covering indexes sebagai mitigation kecil.
3. **piutang-pagination** — API contract compatible pagination; kemudian projection outstanding.
4. **fraud-batch-read** — lokal, risiko rendah, test exactness read model.
5. **catalog/index hygiene** — index kecil setelah lane besar, dengan EXPLAIN regression tests.

Setiap lane harus membawa benchmark before/after memakai dataset hash yang sama atau profil harness yang sama. Bukti merge minimal: `EXPLAIN QUERY PLAN` aktual dan distribusi latency endpoint after, bukan hanya keberadaan index baru.

## Lampiran reproducibility

Evidence temporer selama analisis:

- `%TEMP%\kasir-production-scale-vIXsRR\scale-rehearsal-report.json`
- `%TEMP%\kasir-perf-analysis\quietprobe.out`
- `%TEMP%\kasir-perf-analysis\quiet_experiments.out`
- `%TEMP%\kasir-perf-analysis\endpoints.json`
- `%TEMP%\kasir-perf-analysis\digest.out`

File temporer bukan artifact repo. Reproduksi ulang memakai command harness dan SQL yang tercantum di dokumen ini.
