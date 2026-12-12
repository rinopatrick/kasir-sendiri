# Evidence implementasi P0-1: agregasi report accounting di SQL

Tanggal pengukuran: 2026-12-12  
Branch lane: `perf/report-aggregation`  
Baseline source: `75d83336e7dff0f460619677133cafb1f703ba18` plus perubahan lane untuk pengukuran after.

## 1. Metode dan reproduksibilitas

Harness yang dipakai sama untuk before dan after:

```sh
KASIR_SCALE_ARTIFACT_ROOT=<artifact-root> \
KASIR_SCALE_BENCHMARK_ITERATIONS=15 \
KASIR_SCALE_BACKUP_DRILL=0 \
KASIR_SCALE_MEMORY_ROUNDS=1 \
node scripts/scale/run-rehearsal.ts
```

Profil harness: seed `20260331`, 10.000 item, 500 customer, 100.000 sale, 120 hari dari `2025-12-01`, 3 lokasi. Dataset yang dihasilkan:

- hash dataset: `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254` pada before **dan** after;
- 105.153 journal entries;
- 523.793 journal lines;
- database 280.694.784 bytes.

Artifact mentah disimpan di luar repo:

- before: `C:\Users\patri\AppData\Local\Temp\kasir-p0-1-before\scale-rehearsal-report.json`
- after: `C:\Users\patri\AppData\Local\Temp\kasir-p0-1-after\scale-rehearsal-report.json`
- probe index: `C:\Users\patri\AppData\Local\Temp\kasir-p0-1-index-GzwUHi\index-probe.json`
- matriks bentuk query/index: `C:\Users\patri\AppData\Local\Temp\kasir-p0-1-logs\income-shape-index-matrix.json`
- EXPLAIN tersimpan: `C:\Users\patri\AppData\Local\Temp\kasir-p0-1-logs\report-plans.json`

Endpoint yang diukur identik dengan harness analisis:

- `GET /api/accounting/trial-balance?asOf=2026-03-30`
- `GET /api/accounting/income-statement?from=2025-12-01&to=2026-03-30`

`rowsOrBytes` pada laporan harness adalah byte response JSON, bukan jumlah baris akun.

## 2. Keputusan contract periode

Perubahan semantic yang disengaja: untuk trial balance, `asOf` sekarang adalah alias backward-compatible untuk upper-bound inklusif `to`.

- `asOf` saja dipetakan ke `document_date <= asOf`.
- `to` saja tetap berarti `document_date <= to`.
- `asOf` dan `to` dengan tanggal sama diterima sebagai contract yang sama.
- `asOf` dan `to` dengan tanggal berbeda ditolak fail-closed dengan `TypeError('asOf and to conflict')` daripada memilih satu secara implisit.
- Response echo `filter.to` berisi upper-bound yang benar-benar dipakai query.

Ini memperbaiki bug lama di mana endpoint menerima `asOf`, tetapi service mengabaikannya sehingga query trial balance menjadi unbounded.

## 3. Distribusi latency endpoint before/after

Kedua run memakai dataset hash yang sama dan 15 iterasi per endpoint. Angka dalam milidetik.

| Endpoint | before min | before p50 | before p95 | before max | before mean | after min | after p50 | after p95 | after max | after mean | speedup p50 | speedup mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| trial balance | 11023.120 | 13638.695 | 31112.022 | 31112.022 | 14500.671 | 1439.355 | 1509.219 | 1665.666 | 1665.666 | 1515.753 | **9.04x** | **9.57x** |
| income statement | 6738.190 | 8475.864 | 11091.517 | 11091.517 | 8739.349 | 621.715 | 667.477 | 861.631 | 861.631 | 684.710 | **12.70x** | **12.76x** |

Keterangan:

- Klaim rasio di atas hanya untuk latency endpoint end-to-end yang benar-benar diukur harness.
- Before p95 trial balance memiliki outlier besar; p50 dan mean tetap menunjukkan improvement yang sama arahnya.
- Response byte trial balance berubah sedikit (`3806` → `3814` bytes) karena filter upper-bound kini di-echo dengan benar.
- Target orde dari dokumen analisis tercapai pada run ini: trial berada di orde 1–2 detik dan income sub-detik sampai sekitar 1 detik.

## 4. EXPLAIN QUERY PLAN aktual

### 4.1 Before — trial balance raw production

Karena `asOf` diabaikan, query tidak punya predicate tanggal:

```text
SCAN l USING INDEX sqlite_autoindex_accounting_journal_lines_1
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
SEARCH a USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR ORDER BY
```

Query membawa journal lines ke JS dan meng-order seluruh line untuk ordering yang sebenarnya tidak dibutuhkan agregat report.

### 4.2 Before — income statement raw production

```text
SEARCH e USING INDEX accounting_journal_document_date_idx (document_date>? AND document_date<?)
SEARCH l USING INDEX sqlite_autoindex_accounting_journal_lines_1 (journal_id=?)
SEARCH a USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR LAST 3 TERMS OF ORDER BY
```

### 4.3 After — trial balance company-wide

```sql
SELECT l.account_id,
  SUM(l.debit_minor) AS debit_minor,
  SUM(l.credit_minor) AS credit_minor
FROM accounting_journal_lines l
JOIN accounting_journal_entries e ON e.id = l.journal_id
WHERE e.document_date <= ?
GROUP BY l.account_id
```

Plan:

```text
SCAN l USING INDEX accounting_journal_lines_account_idx
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
```

Index existing `accounting_journal_lines_account_idx` sekarang hidup; tidak ada `USE TEMP B-TREE FOR ORDER BY`.

### 4.4 After — income statement company-wide

```sql
SELECT l.account_id,
  a.code AS account_code,
  a.name AS account_name,
  a.type AS account_type,
  SUM(l.debit_minor) AS debit_minor,
  SUM(l.credit_minor) AS credit_minor
FROM accounting_accounts a
CROSS JOIN accounting_journal_lines l
CROSS JOIN accounting_journal_entries e
WHERE l.account_id = a.id AND e.id = l.journal_id
  AND e.document_date >= ? AND e.document_date <= ?
  AND a.type IN (?,?,?,?)
GROUP BY a.id
```

Plan:

```text
SCAN a
SEARCH l USING INDEX accounting_journal_lines_account_idx (account_id=?)
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
```

Tidak ada temporary B-tree untuk `ORDER BY` maupun `GROUP BY`. `CROSS JOIN` dipakai sebagai join-order hint SQLite yang terukur; ordering output report tetap dilakukan di level daftar akun/section yang kecil, bukan dengan meng-order semua journal lines.

## 5. Evaluasi composite index scoped/location-heavy

Query final diuji pada copy database scale yang sama, sebelum dan sesudah membuat:

```sql
CREATE INDEX accounting_journal_lines_location_account_cover_idx
ON accounting_journal_lines(location_id, account_id, journal_id, debit_minor, credit_minor);
```

### 5.1 Plan sebelum index composite — scoped trial balance

```text
SEARCH l USING INDEX accounting_journal_lines_location_idx (location_id=?)
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
USE TEMP B-TREE FOR GROUP BY
```

### 5.2 Plan sesudah index composite — scoped trial balance

```text
SEARCH l USING COVERING INDEX accounting_journal_lines_location_account_cover_idx (location_id=?)
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
```

Temporary B-tree grouping hilang. Timing primitive trial scoped tidak membaik signifikan pada median (`905.455` ms → `948.680` ms), tetapi p95 membaik (`1660.061` ms → `1081.419` ms); biaya dominan query ini tetap lookup entry per line.

### 5.3 Plan sesudah index composite — scoped income statement

```text
SCAN a
SEARCH l USING COVERING INDEX accounting_journal_lines_location_account_cover_idx (location_id=? AND account_id=?)
SEARCH e USING INDEX sqlite_autoindex_accounting_journal_entries_1 (id=?)
```

Index menjadi benar-benar covering untuk predicate `(location_id, account_id)` dan kolom agregat. Timing primitive query final pada matriks 5 sample:

| Query income final | p50 tanpa composite | p50 dengan composite | speedup |
|---|---:|---:|---:|
| company-wide | 655.784 ms | 649.895 ms | tidak material |
| scoped location 1 | 1302.895 ms | 318.856 ms | **4.09x** |

Ini adalah measurement primitive SQL saja, bukan klaim latency endpoint scoped end-to-end.

### 5.4 Keputusan index

Composite index **dibuat sebagai migration step v23** karena:

1. EXPLAIN final membuktikan index dipakai sebagai `COVERING INDEX` untuk scoped query;
2. temporary B-tree grouping trial scoped hilang;
3. scoped income query final membaik sekitar 4.09x pada dataset production-scale;
4. company-wide query tidak bergantung pada index ini, sehingga index adalah additive optimization untuk akses location-heavy.

Biaya yang terukur juga didokumentasikan:

- pembuatan index pada copy database scale: `1871.523` ms;
- ukuran database copy naik dari `280694784` ke `301395968` bytes, tambahan `20701184` bytes (~19.74 MiB, ~7.37%);
- index ikut menambah biaya maintenance setiap insert/update journal line. Tidak ada write-path production yang diubah lane ini.

Catatan integrasi migration: production schema di branch ini tetap v19. v20/v21/v22 dipesan lane lain, sehingga step v23 diekspor sebagai migration additive lane-local di `src/db/report-aggregation-migration.ts` dan tidak dipaksakan masuk `SCHEMA_VERSION` v19. Step tersebut harus di-wire orchestrator setelah slot v20–v22 tersedia agar invariant migrasi contiguous tetap terjaga. Endpoint benchmark after di atas dijalankan pada schema v19 tanpa composite; hal ini konservatif karena endpoint company-wide memang tidak membutuhkan composite tersebut.

## 6. Correctness dan regression coverage

Test lane mencakup:

- `asOf` sebagai alias inklusif `to` pada service;
- konflik `asOf`/`to` berbeda ditolak eksplisit;
- endpoint HTTP `/api/accounting/trial-balance?asOf=...` benar-benar tidak memasukkan dokumen future;
- known-values income statement exact per account dan per section;
- ordering output account/report berdasarkan account code;
- regression SQL memakai `SUM(debit_minor)`/`SUM(credit_minor)` + `GROUP BY`;
- tidak ada ordering raw journal lines (`document_date`, `posted_at`, `line_no`) di query aggregate;
- EXPLAIN aggregate tidak memakai temporary B-tree ordering/grouping pada bentuk final company-wide;
- migration step v23 membuat index composite dengan urutan kolom exact dan planner memakai covering index untuk scoped reports.

Report lain yang masih membutuhkan line-level detail tetap memakai `financialLines()`; helper raw tersebut tidak dihapus karena masih dipakai general ledger, balance sheet, cash flow, cash/bank position, clearing aging, dan read model lain di luar scope P0-1.
