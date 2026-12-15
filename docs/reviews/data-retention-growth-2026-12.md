# Audit Pertumbuhan Data dan Strategi Retensi — 2026-12

Lane: `audit-data-retention-growth`
Sifat: **read-only terhadap kode produksi**. Dokumen ini berisi analisis dan rekomendasi saja; tidak ada implementasi retensi, penghapusan data, atau perubahan schema yang dilakukan lane ini.

## Ringkasan eksekutif

1. **Database inti tumbuh sekitar 2,8–3,7 KB per penjualan** tergantung apakah audit production nyata dihitung. Pada harness 100k→200k sales, snapshot vacuumed SQLite tumbuh 280,6 MB per 100k sales (~2.806 byte/sale). Tambahan audit production minimum satu event per sale menambah ~601 byte/sale terukur, sehingga model operasional yang lebih realistis adalah ~3,4–3,7 KB/sale sebelum metadata attachment.
2. **Ukuran database 5 tahun masih orde 1–4 GiB**, bukan puluhan GB, untuk toko kecil-menengah. Pada skenario dasar 300 sales/hari × 330 hari/tahun, proyeksi database 5 tahun adalah ~1,67 GiB termasuk audit minimal dan metadata attachment ringan. Masalah utama bukan kapasitas database inti.
3. **Masalah retensi terbesar adalah amplifikasi backup dan bytes attachment eksternal.** Setiap protected backup package memuat plaintext snapshot **dan** encrypted payload, sehingga satu package ≈2× ukuran snapshot. Pada skenario dasar tahun 5, satu package ~3,34 GiB; menyimpan 23 package sekaligus (7 daily + 4 weekly + 12 monthly, upper bound pada ukuran akhir) dapat mencapai ~77 GiB. Attachment eksternal pada asumsi 10% sales punya foto 250 KB sudah ~11,5 GiB sebelum redundancy backup.
4. **Degradasi critical path tidak akan diselesaikan oleh retensi data.** Bukti query plan menunjukkan checkout exact-stock memakai view `movement_stock_exact` yang **full-scan `movements` dua kali per pembacaan stok**; fraud scan membaca seluruh fact tables ke memory; audit write melakukan `MAX(occurred_at)` yang scan index seluruh audit history. Ini masalah arsitektur akses data, bukan masalah yang aman diperbaiki dengan menghapus immutable evidence.
5. **Restore drill masih feasible tetapi window-nya menyempit.** Pada 200k sales / snapshot 549 MiB: backup create 7,20 s, verify 0,82 s, protected restore drill 25,52 s. Ekstrapolasi linear kasar: database/snapshot 3 GiB membutuhkan create ~34 s dan drill ~143 s. Masih feasible untuk maintenance window malam, tetapi tidak untuk operasi ad-hoc siang hari.
6. **Immutable evidence tidak boleh diarsipkan dengan DELETE.** 113 trigger database menegakkan no-update/no-delete pada journal, movements, sale/payment documents, audit events, fraud evidence/findings, attachment metadata/events, opname, returns, receivables, dan backup custody evidence. Kandidat retensi yang aman dalam desain sekarang terutama **backup package superseded**, karena modul `src/backup/retention.ts` sudah menulis terminal custody evidence sebelum menghapus satu package utuh. Retensi row-level database inti memerlukan spec/migration baru; jangan dilakukan ad-hoc.

Rekomendasi tertinggi: **pertahankan semua immutable evidence di database live; kendalikan biaya melalui retensi backup package, kebijakan bytes attachment eksternal, dan perbaikan akses data**. Jangan memulai dengan purge data operasional.

## 1. Metode, sumber bukti, dan batasan

### 1.1 Harness dan probe yang dipakai

- Harness existing `scripts/scale/rehearse-production-scale.ts`, profile production-scale: 10.000 items, 500 customers, 3 locations, 100k sales/120 hari.
- Copy database scale lama: `scale-rehearsal.sqlite`, 100k sales, file database 308.588.544 bytes (~294,3 MiB), schema backup manifest v23.
- Probe lane tambahan 200k sales/240 hari pada schema migration current (`user_version=24`): file database 601.481.216 bytes (~573,5 MiB).
- `dbstat` dipakai untuk ukuran table+index pada database 100k.
- Probe sintetis direct-insert dipakai untuk mengukur marginal storage `audit_events`, fraud findings, dan attachment metadata karena seed harness bypass service layer.
- Probe operabilitas memakai copy database, bukan database asli.

### 1.2 Batasan penting

1. **Seed bypass service layer.** Akibatnya harness 100k hanya punya 31 `audit_events` dan tidak punya attachments/fraud findings production-like. Angka audit/attachment/findings adalah model marginal terukur, bukan telemetry production.
2. **Schema state tidak identik.** Database 100k lama adalah schema v23; probe 200k memakai schema v24 termasuk `receivable_outstanding_projection`. Endpoint piutang 100k-v23 vs 200k-v24 tidak apple-to-apple.
3. **Exact-only runtime tetap tidak terukur.** Temuan P0 lane scale-revalidation masih berlaku: migrasi exact-only gagal pada database besar karena `canonicalJson` breadth 500. Pengukuran ini menggambarkan runtime dual-write/compatibility, bukan exact-only final.
4. **Timing adalah single-machine Windows loopback.** Berguna untuk orde besaran dan scaling shape, bukan SLA hardware minimum.
5. Asumsi attachment eksternal sangat sensitif terhadap perilaku pengguna. Tidak ada data production nyata; skenario harus diperlakukan sebagai model kapasitas.

## 2. Model pertumbuhan database

### 2.1 Pengukuran aktual 100k sales (table + index)

Database file: 308.588.544 bytes; page size 4.096; page count 75.339; freelist 0.

| object utama | rows | table+index | byte/sale harness | share file |
|---|---:|---:|---:|---:|
| `accounting_journal_lines` | 523.814 | 114,33 MiB | 1.198,8 | 38,8% |
| `accounting_journal_entries` | 105.161 | 58,14 MiB | 609,6 | 19,8% |
| `movements` | 173.906 | 53,70 MiB | 563,1 | 18,2% |
| `sale_documents` | 100.002 | 21,82 MiB | 228,8 | 7,4% |
| `payment_allocations` | 100.003 | 15,42 MiB | 161,7 | 5,2% |
| `fraud_sale_line_evidence` | 141.747 | 9,74 MiB | 102,2 | 3,3% |
| `fraud_sale_payment_evidence` | 100.003 | 6,27 MiB | 65,8 | 2,1% |

Tujuh object itu mewakili ~95% file. Tiga besar — journal lines, journal entries, movements — adalah ~76% file. Karena itu retensi row-level yang menyasar tabel kecil tidak akan menyelesaikan growth database. Catatan: row counts pada tabel ini diambil setelah write-rehearsal kecil harness (mis. dua sale tambahan), sehingga byte/sale adalah rata-rata operasional yang dibulatkan per 100k sales seed, bukan marginal exact per satu sale.

### 2.2 Scaling linear 100k → 200k sales

| metrik | 100k sales | 200k sales | delta per 100k tambahan |
|---|---:|---:|---:|
| database file bytes | 308.588.544 (~294,3 MiB) | 601.481.216 (~573,5 MiB) | 292.892.672 (~279,4 MiB) |
| backup snapshot bytes (`VACUUM INTO`) | 295.608.320 (~281,9 MiB) | 576.245.760 (~549,5 MiB) | 280.637.440 (~267,6 MiB) |
| rows sale documents | 100.000 | 200.000 | 100.000 |
| rows movements | 173.895 | 317.940 | 144.045 |
| rows journal entries | 105.153 | 210.303 | 105.150 |
| rows journal lines | 523.793 | 1.017.883 | 494.090 |

Model snapshot baseline:

```text
snapshot_bytes ≈ 14.970.880 + sales × 2.806,4
```

`VACUUM INTO` penting: backup production tidak menyalin file database mentah; ia membuat snapshot vacuumed. Karena itu file live dapat lebih besar dari snapshot walau freelist nol.

### 2.3 Marginal storage untuk audit, fraud findings, attachment metadata

Probe sintetis pada copy database 100k:

| object | shape probe | marginal terukur |
|---|---|---:|
| `audit_events` | 100.000 events payload sale-posted realistic | **600,6 byte/row** termasuk index |
| `fraud_findings` | 1.000 findings | 491,5 byte/finding |
| `fraud_finding_sources` | 3.000 sources | 203,4 byte/source |
| `fraud_finding_reviews` | 1.000 reviews | 135,2 byte/review |
| `attachment_blobs` | 10.000 blobs | 421,1 byte/row |
| `attachments` | 10.000 attachments | 423,1 byte/row |
| `attachment_links` | 10.000 links | 330,1 byte/row |
| `attachment_events` | 20.000 events | 328,1 byte/row |

Untuk satu attachment dengan satu blob, satu metadata row, satu link, dan dua events, metadata SQLite ≈ **1.830 byte/attachment**. Itu kecil dibanding bytes file eksternal; pada asumsi rata-rata 250 KB/file, satu attachment eksternal ~140× lebih besar dari metadata database-nya.

Audit production minimum yang wajar dimodelkan adalah satu `sale.document.posted` per sale. Aktivitas lain — login, drawer close, void/return, approval, read sensitif, backup, attachment read — menambah lagi. Dokumen ini memakai 1 event/sale sebagai lower bound, bukan estimasi lengkap.

### 2.4 Asumsi transaksi dan proyeksi 1/3/5 tahun

Asumsi operasional yang didokumentasikan:

- Toko buka **330 hari/tahun**.
- Skenario small: **150 sales/hari** = 49.500 sales/tahun.
- Skenario base small-medium sibuk: **300 sales/hari** = 99.000 sales/tahun.
- Skenario high stress: **600 sales/hari** = 198.000 sales/tahun. Harness 833 sales/hari adalah stress profile 120 hari, bukan asumsi tahunan.
- Snapshot baseline memakai model vacuumed di §2.2.
- Realistic DB menambah 601 byte/sale audit minimal + metadata attachment untuk 10% sales.
- External attachment bytes memakai 10% sales × 250 KB/file. Ini skenario, bukan pengukuran.

| skenario | horizon | sales | core DB no-audit | realistic DB | satu backup package ≈2× realistic DB | external attachment bytes |
|---|---:|---:|---:|---:|---:|---:|
| small | 1 tahun | 49.500 | 146,8 MiB | 183,8 MiB | 367,5 MiB | 1,15 GiB |
| small | 3 tahun | 148.500 | 411,7 MiB | 522,7 MiB | 1,02 GiB | 3,46 GiB |
| small | 5 tahun | 247.500 | 676,7 MiB | 861,6 MiB | 1,68 GiB | 5,76 GiB |
| base | 1 tahun | 99.000 | 279,2 MiB | 353,2 MiB | 706,4 MiB | 2,31 GiB |
| base | 3 tahun | 297.000 | 809,2 MiB | 1,01 GiB | 2,01 GiB | 6,92 GiB |
| base | 5 tahun | 495.000 | 1,31 GiB | 1,67 GiB | 3,34 GiB | 11,53 GiB |
| high | 1 tahun | 198.000 | 544,2 MiB | 692,2 MiB | 1,35 GiB | 4,61 GiB |
| high | 3 tahun | 594.000 | 1,57 GiB | 2,00 GiB | 4,00 GiB | 13,83 GiB |
| high | 5 tahun | 990.000 | 2,60 GiB | 3,32 GiB | 6,65 GiB | 23,05 GiB |

Interpretasi:

1. Database inti masih layak disimpan penuh bertahun-tahun pada SSD single-machine.
2. Working set backup/restore/vacuum memerlukan free space beberapa kali database, bukan hanya ukuran database.
3. Attachment bytes dan backup copies — bukan row database — adalah driver kapasitas dominan.
4. Jika attachment coverage ikut masuk artifact backup, total storage backup dapat tumbuh lebih dari angka package database-only di atas.

### 2.5 Amplifikasi retensi backup

Protected package berisi plaintext snapshot + encrypted payload + manifest + signature. Pada dua measurement aktual:

- 100k: snapshot 295.608.320 bytes, payload 295.609.320 bytes, manifest+signature 1.198 bytes, total package ~591.218.838 bytes (~563,8 MiB).
- 200k: snapshot 576.245.760 bytes, payload 576.246.760 bytes, manifest+signature 1.198 bytes, total package ~1.152.493.718 bytes (~1,07 GiB).

Dengan demikian setiap snapshot yang dipertahankan memakan hampir **2×** ukuran database vacuumed. Upper bound steady-state untuk menyimpan 7 daily + 4 weekly + 12 monthly = 23 package pada ukuran akhir horizon:

| skenario base | realistic DB akhir | upper bound 23 package |
|---|---:|---:|
| 1 tahun | 353,2 MiB | 15,87 GiB |
| 3 tahun | 1,01 GiB | 46,32 GiB |
| 5 tahun | 1,67 GiB | 76,77 GiB |

Upper bound ini menganggap semua 23 package sebesar database akhir; package lama sebenarnya lebih kecil. Angka tetap berguna untuk capacity planning konservatif.

## 3. Titik degradasi critical path

### 3.1 Budget/baseline yang sudah terbukti

Lane `scale-revalidation-2026-12` membuktikan di 100k sales schema v23:

- POS scan search: O(1), ~0,000025 ms per lookup setelah index Map.
- `/api/bootstrap`: p50 340 ms warm; threshold rehearsal 1.500 ms.
- piutang open-items: p50 64 ms warm; threshold rehearsal 400 ms.
- kartu stok: p50 8,9 ms warm; threshold rehearsal 50 ms.
- fraud findings endpoint: p50 92 ms warm, regresi non-SQL walau SQL batching 6 ms.
- trial balance: p50 1.360 ms; threshold rehearsal 20.000 ms.
- income statement: p50 595 ms; threshold rehearsal 11.000 ms.

Probe lane ini pada 200k sales schema v24:

| endpoint | p50 200k | threshold rehearsal | catatan |
|---|---:|---:|---|
| scan search client | 2,67 ms untuk build lookup 10k items + 10.000 scan misses | 10 ms | tetap jauh di bawah threshold; lookup marginal tetap orde mikrodetik |
| `/api/bootstrap` | 280,3 ms | 1.500 ms | headroom ~5x |
| piutang open-items | 28,6 ms | 400 ms | v24 memakai `receivable_outstanding_projection`; tidak dibandingkan langsung dengan v23 |
| kartu stok | 12,9 ms | 50 ms | masih dalam budget, p95 37,4 ms |
| trial balance | 2.570,8 ms | 20.000 ms | scaling kira-kira linear dengan journal lines |
| income statement | 844,2 ms | 11.000 ms | masih headroom besar |

Kesimpulan read endpoints: pada 200k sales current schema belum ada yang melewati budget. Trial balance/income statement tetap linear karena agregasi full-period, tetapi masih jauh di bawah threshold pada skala ini.

### 3.2 Checkout exact stock — degradation paling langsung

Write-operation harness 100k mengukur:

| operation | p50/observed |
|---|---:|
| sale exact cash | 1.531 ms |
| sale exact mixed credit | 1.349 ms |
| sale idempotent replay | 1.224 ms |
| sale idempotency conflict rejection | 1.077 ms |
| drawer close exact | 2.145 ms |
| transfer concurrent batch | 6.963 ms |
| receivable payment backoffice | 82 ms |

Angka sale ini single observation, tetapi query plan menjelaskan mengapa bentuk degradasinya struktural. Pada database 200k:

```sql
SELECT qty_scaled FROM movement_stock_exact WHERE item_id = 5000 AND location_id = 1;
```

plan:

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

Artinya setiap exact stock availability check membaca ulang seluruh `movements` dua cabang, lalu aggregasi in-memory. Probe read-only pada database 200k (60 query atas tiga item) mengukur shape produksi ini p50 **273 ms per availability check**. Sebagai shape comparison, indexed aggregate per item hanya p50 0,18 ms dan lookup `stock_balance_projection` legacy p50 0,13 ms; comparison ini tidak semantically equivalent, tetapi menunjukkan bahwa biaya 273 ms bukan harga inherent pembacaan saldo per item — ia berasal dari bentuk view full-scan. Sale 5–8 line dapat membayar detik hanya untuk availability checks.

Ketika movements tumbuh linear dengan sales, biaya checkout ikut linear. Pada 100k sales movements sudah ~174k rows; pada base 5 tahun proyeksi movements ~850k rows. Tanpa perubahan akses data, checkout akan makin buruk walaupun database masih kecil.

Retensi tidak boleh menjadi solusi: `movements` immutable dan merupakan source of truth inventory. Solusi yang aman adalah exact stock projection/materialized balance yang tetap verifiable terhadap immutable movements, bukan penghapusan movements.

### 3.3 Audit write — hidden linear tax pada hampir semua critical paths

`writeAuditEvent` selalu menjalankan:

```sql
SELECT MAX(occurred_at) AS maxAt FROM audit_events
```

untuk deteksi clock rollback. Index yang tersedia adalah `(action, occurred_at)`, `(actor_user_id, occurred_at)`, `(object_type, object_id, occurred_at)`; tidak ada index yang membuat global max occurred_at O(log n)/O(1). Query plan terukur:

```text
SEARCH audit_events USING COVERING INDEX audit_events_actor_idx
```

Probe pada copy database:

| audit rows | `SELECT MAX(occurred_at)` p50 | `writeAuditEvent` p50 |
|---:|---:|---:|
| 31 | 0,168 ms | 4,78 ms |
| 100.031 | 21,46 ms | 21,42 ms |

Ini pertumbuhan linear kasar ~21 ms per 100k audit rows. Titik 50 ms untuk audit write tunggal tercapai sekitar **230k audit rows**. Pada skenario base 99k sales/tahun dan minimum satu audit per sale, itu terjadi sekitar tahun ke-2–3; pada 495k sales tahun 5 overhead audit write dapat ~100 ms per event. Composite operation yang menulis beberapa audit events mendapat kelipatannya.

Ini tidak berarti checkout 50 ms; checkout sudah jauh di atas itu karena exact stock scan. Artinya audit sendiri akan menjadi latency tax signifikan pada semua write dan sensitive reads (mis. fraud findings write-audit-per-read). Rekomendasi teknisnya adalah index/checkpoint monotonic khusus atau perubahan desain clock-rollback detection — bukan purge `audit_events`, yang dilarang trigger.

### 3.4 Fraud scan — full-table memory scan, degradation paling berbahaya

`runFraudScan` membaca seluruh fact tables tanpa highwater filtering:

```sql
SELECT * FROM cash_sessions ORDER BY id;
SELECT e.*, ... FROM fraud_sale_line_evidence ...;
SELECT * FROM movements ORDER BY id;
SELECT * FROM sale_documents ORDER BY rowid;
SELECT * FROM payment_allocations ORDER BY id;
SELECT * FROM audit_events ORDER BY id;
```

Probe pada 100k sales:

| run | wall time | memory sesudah return |
|---|---:|---:|
| first startup scan | 4.628 ms | RSS 845 MB, heap used 684 MB |
| repeat scheduled scan | 3.628 ms | RSS 1.512 MB, heap used 1.316 MB |

Catatan: event loop tidak dapat sampling selama scan sinkron, jadi heap sesudah return bukan peak exact; repeat menunjukkan retensi/alokasi ratusan MB per scan. Harness juga hanya punya 31–34 audit rows, sehingga production dengan audit nyata akan lebih berat.

Ekstrapolasi linear kasar:

- base 1 tahun (~99k sales): ~3,6 s dan ~0,6–0,7 GB heap delta/scan.
- base 3 tahun (~297k sales): ~11 s dan ~1,9–2,1 GB.
- base 5 tahun (~495k sales): ~18 s dan ~3,1–3,5 GB sebelum audit production penuh.
- high 5 tahun (~990k sales): ~36 s dan >6 GB — praktis tidak feasible pada Node default heap single-process.

Deduplication findings membuat scan repeat tidak menambah findings baru, tetapi **tidak membuat scan incremental**. Checkpoint highwater dicatat, namun fact queries masih full scan. Ini harus diperlakukan sebagai scaling blocker sebelum database mencapai beberapa ratus ribu sales, terutama bila scan berjalan startup/foreground.

### 3.5 Piutang, kartu stok, fraud findings endpoint

- **Piutang:** schema v24 memiliki `receivable_outstanding_projection`; pada 200k p50 28,6 ms. Ini menjawab regresi laten `MATERIALIZE allocation_totals` di schema v23. Risiko bergeser ke correctness/pertumbuhan projection maintenance, tetapi projection rows bounded oleh dokumen receivable (~1/12 sales di harness), bukan allocations.
- **Kartu stok:** endpoint memakai `movements_item_id_idx` dan selective per item. Ini scalable. Yang tidak scalable adalah exact availability check di posting path melalui view penuh, meski keduanya membaca movement history.
- **Fraud findings endpoint:** pagination sudah keyset dan SQL batching cepat di lane sebelumnya. Risiko growth jangka panjang bukan query findings utama, melainkan audit write per read (§3.3) dan overhead non-SQL yang belum diprofile.

### 3.6 Ringkasan titik crossing terhadap budget

Tabel ini menjawab “di ukuran berapa budget mulai dilewati” dengan membedakan budget formal rehearsal dan referensi operasional. Angka crossing adalah ekstrapolasi linear kasar, bukan prediksi exact.

| critical path | budget acuan | bukti scale | estimasi titik crossing | confidence |
|---|---|---|---|---|
| checkout sale posting | **belum ada budget formal** di scale-revalidation; 400 ms hanya referensi interaktif backoffice/read | 1,35–1,53 s per sale pada 100k | **sudah di luar referensi interaktif sejak 100k**; memburuk linear karena `movement_stock_exact` full-scan | tinggi untuk structural shape; formal budget harus ditetapkan |
| fraud scan | belum ada budget formal; risiko utama memory/startup window | 3,63–4,63 s dan indikasi 0,6–0,7 GB heap delta per scan pada 100k | mulai berisiko berat di **300k–500k sales**; high multi-year dapat menembus heap Node sebelum latency menjadi satu-satunya masalah | medium; memory measurement bukan peak exact |
| audit write | 50 ms sebagai referensi interactive tax, bukan threshold formal | p50 21,4 ms pada 100k audit rows | **~230k audit rows** untuk 50 ms/event; ~500k rows untuk ~100 ms/event | tinggi untuk linear scan |
| kartu stok | 50 ms formal rehearsal | p50 12,9 ms pada 200k; p95 37,4 ms | jika density movements/item sama, rough crossing p50 di **~700k–800k sales**; p95 bisa lebih awal | low-medium; biaya tergantung distribusi item, bukan total sales global |
| piutang open-items | 400 ms formal rehearsal | p50 28,6 ms pada 200k schema v24 dengan projection | **tidak ada crossing yang dapat diproyeksikan valid** dari total sales; projection membuat first page tidak lagi full-allocation scan | n/a |
| `/api/bootstrap` | 1.500 ms formal rehearsal | p50 280 ms pada 200k | **tidak sales-driven** selama item/customer count tetap; crossing ditentukan ukuran catalog/payload, bukan sales history | n/a |
| trial balance | 20.000 ms formal rehearsal | p50 2.571 ms pada 200k | sekitar **1,5–1,6 juta sales** bila linear pada journal lines | medium |
| income statement | 11.000 ms formal rehearsal | p50 844 ms pada 200k | sekitar **2,6 juta sales** bila linear | medium |

Kesimpulan crossing: read endpoints yang sudah di-index/projection masih punya headroom sampai jutaan sales atau tidak driven oleh sales history. Yang lebih dulu menjadi blocker adalah **checkout posting, audit write, dan fraud scan** — ketiganya pada ratusan ribu sales, bukan jutaan.

## 4. Operabilitas backup, restore, vacuum

### 4.1 Pengukuran aktual

| operasi | 100k sales / 281,9 MiB snapshot | 200k sales / 549,5 MiB snapshot |
|---|---:|---:|
| protected backup create (`VACUUM INTO` + encrypt/sign) | 4.405 ms | 7.202 ms |
| protected authenticity verify | 608 ms | 824 ms |
| protected restore drill | tidak diukur di run lama | **25.524 ms, pass** |
| threshold backup harness | 30.000 ms | pass |

Vacuum/integrity probes pada copy 100k:

| operasi | waktu |
|---|---:|
| copy file database 294 MiB | 0,185 s |
| `PRAGMA quick_check` | 1,923 s |
| `PRAGMA integrity_check` | 10,404 s |
| `VACUUM` full rewrite | 5,216 s |
| `ANALYZE` | 1,137 s |

`VACUUM` pada copy 100k menurunkan file dari 308.588.544 ke 295.608.320 bytes walau freelist awal nol. Ini konsisten dengan snapshot backup yang dibuat melalui `VACUUM INTO`.

### 4.2 Ekstrapolasi maintenance window

Dengan scaling linear kasar dari dua titik backup:

| snapshot size | create estimate | verify estimate | restore drill estimate linear |
|---:|---:|---:|---:|
| 0,28 GiB (100k) | 4,4 s | 0,6 s | ~13 s* |
| 0,54 GiB (200k) | 7,2 s | 0,8 s | 25,5 s measured |
| 1,5 GiB | 17,5 s | 1,6 s | ~71 s |
| 3,0 GiB | 33,6 s | 2,9 s | ~143 s |

\* 100k drill tidak diukur; angka ini interpolasi linear mundur dan hanya indikatif.

Kesimpulan operabilitas:

1. Restore drill tetap feasible dalam maintenance window 5–10 menit sampai database beberapa GiB.
2. Drill tidak feasible sebagai operasi kasual saat toko ramai karena decrypt+copy+semantic verification menyentuh seluruh dataset.
3. `VACUUM` rutin tidak diperlukan hanya karena database bertambah; backup sendiri sudah `VACUUM INTO`. Full vacuum live hanya berguna setelah reclamation besar dan membutuhkan lock/maintenance window plus free disk sekitar ukuran database baru.
4. Bottleneck storage operasional adalah retensi banyak backup package, bukan waktu membuat satu backup.

### 4.3 Status retention backup saat ini

`src/backup/retention.ts` sudah memiliki primitive yang baik:

- evaluasi read-only fail-closed;
- package metadata/bytes diverifikasi sebelum deletion;
- evidence kinds `pre_update`, `pre_restore`, `drill` tidak pernah dihapus retention;
- investigation/custody holds, active restore incarnation, dan live copy references memblokir deletion;
- execution menulis hash-chained `retirement_executed` custody event plus audit sebelum bytes dihapus;
- deletion bersifat all-or-nothing per package dan tidak pernah menyentuh attachment source store.

Namun:

- `retention_hold` production capability masih explicitly closed (`backup_retention_hold_not_implemented`);
- retirement tidak terekspos di operator CLI (`create/list/verify/copy/drill/provision...` saja);
- scheduler state default disabled dan tidak terlihat policy umur/count otomatis;
- copy/export off-device production capability juga masih closed.

Jadi substrate evidence-aware ada, tetapi operasional retensi belum menjadi workflow owner yang aman dan mudah.

## 5. Inventory unbounded vs bounded

### 5.1 Unbounded operational/evidence tables

Kelompok ini tumbuh dengan transaksi atau events operasional. Mayoritas dilindungi trigger immutable dan **tidak boleh dihapus in-place**.

| kelompok | tables |
|---|---|
| sales/payments/inventory core | `sale_documents`, `movements`, `payment_allocations`, `posting_requests` |
| accounting source of truth | `accounting_journal_entries`, `accounting_journal_lines`, `accounting_drawer_variance_decisions`, `accounting_settlement_evidence` |
| receivables | `receivable_documents`, `receivable_document_cancellations`, `receivable_payment_documents`, `receivable_payment_tenders`, `receivable_payment_allocations`, `receivable_followups` |
| returns/refunds | `sales_return_documents`, `sales_return_lines`, `sales_return_reversals`, `refund_allocations`, `refund_repayment_claims` |
| stock opname/adjustment | `inventory_adjustments`, `inventory_adjustment_reversals`, `stock_opname_sessions`, `stock_opname_lines`, `stock_opname_count_observations`, `stock_opname_interim_movements` |
| cash/audit/security event | `cash_sessions`, `audit_events`, `approvals`, `auth_sessions` |
| fraud evidence/findings | `fraud_sale_line_evidence`, `fraud_sale_payment_evidence`, `fraud_scan_runs`, `fraud_findings`, `fraud_finding_sources`, `fraud_finding_reviews` |
| attachments | `attachment_blobs`, `attachments`, `attachment_links`, `attachment_events` |
| customer lifecycle events | `customer_credit_evaluations`, `customer_manual_hold_events`, `customer_merge_plans`, `customer_merge_members` |
| reminder operations | `receivable_reminder_runs`, `receivable_reminder_outbox_items`, `receivable_reminder_deliveries`, `receivable_reminder_snoozes` |
| backup/restore operations | `backup_inventory`, `backup_payload_protection`, `backup_protected_verifications`, `backup_verifications`, `backup_copies`, `backup_copy_packages`, `backup_custody_events`, `backup_staleness_events`, `backup_restore_drill_runs`, `backup_scheduler_runs`, `backup_catalog_anchors` |
| restore/continuity operations | `continuity_markers`, `restore_incarnations`, `restore_security_evidence`, `restore_continuity_states` |

Catatan: beberapa tabel operational low-volume secara praktis tidak material untuk storage, tetapi tetap secara bentuk unbounded.

### 5.2 Bounded atau slow-changing reference/config/control tables

“Bounded” di sini berarti dibatasi jumlah master data/config/entity, bukan selalu ada constraint hard cap.

| kelompok | tables |
|---|---|
| catalog/master data | `items`, `customers`, `customer_contact_persons`, `customer_types`, `customer_tiers`, `locations`, `banks`, `payment_channels` |
| identity/config | `auth_config`, `auth_roles`, `auth_role_permissions`, `auth_users`, `auth_devices`, `auth_device_enrollments`, `auth_user_roles`, `auth_user_permission_overrides`, `auth_user_location_scopes`, `auth_policy_rules`, `auth_login_throttle`, `first_trusted_device_ceremonies` |
| accounting config/reference | `accounting_accounts`, `accounting_counterparties`, `accounting_posting_rule_sets`, `accounting_posting_rule_lines`, `accounting_channel_custody_versions` |
| credit/reminder config | `customer_credit_policies`, `customer_credit_tier_policies`, `customer_credit_global_policy`, `receivable_reminder_configs`, `receivable_reminder_recipients`, `receivable_reminder_recipient_locations`, `receivable_reminder_pairing_codes` |
| fraud policy/control | `fraud_policy_active`, `fraud_policy_versions`, `fraud_checkpoints` |
| counters/control singletons | `document_ref_sequences`, `inventory_document_sequences`, `accounting_journal_sequences`, `backup_scheduler_state`, `installation_identity` |
| backup key/config reference | `backup_key_epochs`, `backup_key_custody_attestations`, `backup_catalog_configs`, `backup_copy_destinations` |
| opening/migration evidence | `accounting_opening_balance_batches`, `accounting_opening_balance_lines` |
| derived projections | `stock_balance_projection`, `receivable_outstanding_projection` |

`fraud_policy_versions` technically bertambah per policy edit, tetapi frekuensinya administrative dan tidak material. `backup_key_custody_attestations` immutable namun hanya tumbuh saat key registration/rotation.

### 5.3 Kandidat retensi/arsip yang aman

| kandidat | aman sekarang? | analisis tamper-evidence |
|---|---|---|
| backup package superseded | **Ya, paling aman** | Sudah ada design all-or-nothing dengan terminal custody evidence. Retensi package tidak menghapus source-of-truth live DB. Harus tetap owner-explicit/fail-closed sampai workflow production disetujui. |
| derived projections | bukan retensi | `stock_balance_projection` dan `receivable_outstanding_projection` dapat dibangun ulang dari immutable facts. Boleh di-rebuild/repair, tetapi jangan diperlakukan sebagai evidence archival. |
| reminder outbox/deliveries/runs lama | kandidat fase lanjut | Volume kecil. Karena berkaitan komunikasi piutang, purge memerlukan spec legal/audit dan export dulu; jangan dihapus hanya untuk capacity sekarang. |
| expired `auth_sessions` / throttle rows | kandidat hygiene kecil | Tidak material untuk storage. Keamanan/forensik perlu diputuskan eksplisit; audit event utama tetap immutable. |
| attachment **bytes** eksternal | belum aman/diizinkan | Trigger metadata no-delete, permission `attachment.purge` masih `reserved-future`, dan backup retention secara eksplisit tidak menyentuh source store. Perlu spec purge/tombstone bytes terpisah. |
| attachment metadata/database rows | **tidak** | `attachments`, `attachment_blobs`, `attachment_links`, `attachment_events` immutable. |
| `audit_events` | **tidak** | append-only immutable. Tidak boleh DELETE; hanya copy-out/export tambahan. |
| `fraud_sale_*_evidence`, findings, sources, reviews | **tidak** | immutable fraud evidence. Ukurannya moderat; penghapusan merusak investigasi dan dedup chain. |
| `movements`, journal, sale/payment/receivable/return/opname facts | **tidak** | source of truth dan trigger-immutable. Arsip row-level hanya mungkin lewat redesign partition/generation baru, bukan DELETE ad-hoc. |

Kesimpulan inventory: dalam arsitektur sekarang, **retensi database inti bukan tuas yang aman**. Tuas aman jangka pendek adalah backup package lifecycle, copy/export policy, dan bytes attachment eksternal setelah spec purge disetujui.

## 6. Strategi retensi bertahap yang direkomendasikan

### Fase 0 — sekarang: jangan purge, tambahkan visibility

1. Tetapkan policy eksplisit: immutable evidence live DB **tidak dihapus**.
2. Tambahkan monitoring ukuran: database file, page count/freelist, table dbstat top-N, backup package count/bytes, attachment object store bytes, fraud scan duration/RSS.
3. Catat capacity threshold operational: free disk minimal `live DB + satu backup package + satu restore scratch + headroom 20%`. Untuk database 2 GiB ini berarti kira-kira 8–10 GiB free sebelum maintenance besar.
4. Jalankan restore drill terjadwal di maintenance window, bukan siang hari.

### Fase 1 — 0–6 bulan: operasionalisasikan retensi backup package

1. Expose workflow owner untuk `evaluateBackupPackageRetention`/`retireBackupPackage` melalui CLI/UI setelah spec owner gate; jangan silent automation.
2. Policy awal yang disarankan setelah minimal dua verified copies tersedia di media terpisah:
   - daily: 7 package;
   - weekly: 4 package;
   - monthly: 12 package;
   - yearly/annual closing: 5 package atau sesuai kewajiban fiscal owner;
   - `pre_update`, `pre_restore`, `drill`, investigation holds: never automatic delete.
3. Sebelum retiring package: verify authenticity/catalog/custody chain, pastikan ada successor backup verified, tulis owner decision reason exact, lalu gunakan path evidence-first yang sudah ada.
4. Pisahkan policy backup database-only dari artifact coverage attachment; jangan menyalin attachment bytes berulang tanpa deduplication/content-addressed artifact plan.

### Fase 1 paralel — perbaiki degradation yang bukan masalah retensi

Prioritas ini lebih tinggi daripada purge database:

1. **Exact stock projection**: ganti checkout availability read dari `movement_stock_exact` full-scan view ke projection exact yang maintained transactionally dan dapat direkonsiliasi ke `movements`.
2. **Audit highwater/index**: hilangkan scan linear `MAX(occurred_at)` melalui index yang tepat atau checkpoint/monotonic metadata yang tamper-aware.
3. **Fraud scan incremental/windowed**: gunakan checkpoint highwater untuk membatasi fact loading, atau bangun projection/index yang membuat scan tidak perlu memuat seluruh movements/sales/payments/audit ke memory.
4. **Checkout benchmark budget formal**: tambahkan threshold sale posting di scale rehearsal; saat ini harness mengukur write ops tetapi tidak menjadikannya latency budget seperti read endpoints.

### Fase 2 — 6–18 bulan: export/archive read-only, bukan delete

1. Buat export analytical/cold archive per periode (mis. bulan/tahun) dari immutable facts ke file terpisah yang hash-manifested. Live DB tetap mempertahankan row asli.
2. Export harus memuat manifest: schema version, range ids/timestamps, row counts, sha256 per table/chunk, generation/cutover state, dan referential coverage. Tanpa itu export bukan evidence archive, hanya data dump.
3. Gunakan export ini untuk reporting/investigasi offline, mengurangi kebutuhan query forensic terhadap live DB.
4. Bangun lifecycle bytes attachment eksternal: dedup by sha256 sudah ada secara konsep; tentukan kapan tombstoned/quarantined bytes boleh dipurge, bagaimana backup artifact references diverifikasi, dan bagaimana custody purge dicatat. Jangan implementasikan purge sebelum spec ini.

### Fase 3 — >18 bulan / hanya jika database benar-benar menjadi masalah: partition/generation design

Jika suatu saat live DB melampaui kemampuan hardware atau operasional, jangan menambahkan DELETE row-level ke tabel immutable. Desain yang dapat dipertimbangkan:

1. **generation partition append-only baru**: facts periode baru ditulis ke generation/tablespace baru; generation lama tetap immutable dan read-only, bukan dihapus.
2. Checkpoint opening state harus signed/hash-linked ke generation sebelumnya: opening stock, outstanding receivables, account balances, customer/item references, fraud/audit chain anchors.
3. Query lintas periode harus explicit union/partition routing; jangan diam-diam kehilangan history.
4. Perlu proof reconcile: total opening generation baru harus dapat diverifikasi terhadap closing immutable generation lama.
5. Ini adalah migration/spec besar, bukan operasi retensi rutin.

### Kebijakan vacuum/integrity yang disarankan

1. Jangan jadwalkan live `VACUUM` rutin hanya karena umur data.
2. Jalankan `quick_check` lebih sering (mis. mingguan/bulanan) dan `integrity_check` pada maintenance window besar atau sebelum migration.
3. Vacuum live hanya setelah ada reclamation signifikan atau sebelum archival/migration besar, dengan backup verified terlebih dahulu dan free disk memadai.
4. Karena backup melakukan `VACUUM INTO`, snapshot backup sudah compact tanpa mengubah live file.

## 7. Gap pengukuran dan pekerjaan lanjutan

1. **Checkout exact write scaling belum cukup measured**: hanya satu observation di 100k; perlu repeated probe 100k/200k/300k dengan schema current.
2. **Audit production rate belum diketahui**: model memakai minimum 1 event/sale. Instrument count per action di rehearsal service-layer setelah harness bisa menulis lewat service.
3. **Attachment distribution belum diketahui**: perlu telemetry nyata attachment-per-sale, byte size distribution, mime type, dedup hit rate.
4. **Fraud scan memory peak belum precise**: scan sinkron menghalangi sampling event loop; perlu worker/process instrumentation atau streaming implementation.
5. **100k restore drill belum measured langsung**: 200k pass 25,5 s; angka 100k hanya interpolasi.
6. **Exact-only migration P0 masih menghalangi kesimpulan final**: semua proyeksi row size dapat berubah setelah kolom legacy retired dan snapshot/migration scale diperbaiki.

## 8. Rekomendasi akhir

Untuk POS single-machine multi-year:

1. **Jangan melakukan retensi/purge row-level database inti sekarang.** Immutable facts adalah audit trail dan ukurannya masih moderat.
2. **Perlakukan backup package sebagai unit retensi utama.** Operasionalisasikan lifecycle daily/weekly/monthly/yearly dengan evidence-first retirement yang sudah ada, setelah owner workflow dan copy/export prerequisites disetujui.
3. **Prioritaskan tiga performance fixes struktural** — exact stock projection, audit max lookup, fraud scan incremental — karena merekalah yang menentukan apakah sistem masih usable pada 300k–1M sales, bukan ukuran file semata.
4. **Rancang lifecycle attachment eksternal sekarang**, karena bytes attachment akan mendominasi storage jauh sebelum database inti menjadi masalah.
5. **Pertahankan restore drill berkala.** Pada proyeksi 5 tahun base, drill masih orde menit, sehingga feasible asalkan disk/free space dan maintenance window direncanakan.

Keputusan praktisnya: arsitektur saat ini lebih membutuhkan **data access scaling + backup lifecycle discipline** daripada “arsipkan/hapus data lama”. Retensi row-level baru layak dibahas setelah ada generation/archive design yang membuktikan tamper-evidence end-to-end, dan itu harus melalui spec tersendiri.
