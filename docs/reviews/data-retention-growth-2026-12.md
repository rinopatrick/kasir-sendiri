# Audit Pertumbuhan Data dan Strategi Retensi — 2026-12

Lane: `audit-data-retention-growth-r2`
Sifat: **read-only terhadap kode produksi**. Dokumen ini merevisi audit round-1 di file yang sama berdasarkan schema current `user_version=25`; tidak ada implementasi retensi, penghapusan data, atau perubahan schema yang dilakukan lane ini.

## Ringkasan eksekutif

1. **Database inti tetap tumbuh sekitar 2,8 KB per sale pada harness direct-seed, sebelum metadata production-only seperti audit dan posting-requests.** Pengukuran baru pada schema v25 untuk dataset deterministik 100.000 sales menghasilkan file live 310.964.224 byte (~296,5 MiB) dan snapshot vacuumed 297.734.144 byte (~283,9 MiB). Slope linear round-1 dari 100k→200k sales (~2.806 byte/sale) masih konsisten dengan distribusi byte/row current.
2. **Audit production menambah ±676 byte/event, bukan angka nol seperti harness mentah.** Dengan asumsi perencanaan 1,5 audit event/sale, metadata posting-request production, dan metadata attachment ringan, model operasional adalah sekitar **4,84 KB/sale**. Pada skenario dasar 300 sales/hari × 330 hari/tahun, realistic DB 5 tahun adalah **±2,25 GiB**; high scenario 600 sales/hari mencapai **±4,47 GiB** dalam 5 tahun.
3. **Database inti tidak melampaui 5 GB dalam horizon 5 tahun untuk volume toko yang realistis.** Central estimate base scenario menembus 1 GiB sekitar tahun **2,2**, 5 GiB sekitar tahun **11,2**, dan 10 GiB sekitar tahun **22,4**. Pada high scenario waktunya kira-kira setengahnya. Kesimpulan kapasitas: SQLite masih feasible, tetapi backup/artifact working set jauh lebih besar daripada live DB.
4. **Risiko storage terbesar bukan row database inti.** Protected backup package memuat plaintext snapshot dan encrypted payload, sehingga database-only package ≈2× realistic DB. Upper bound 23 package rotasi pada akhir tahun-5 base adalah sekitar **103 GiB**. Attachment external bytes pada skenario 10% sales × 250 KB mencapai **11,53 GiB** dalam 5 tahun base, dan saat ini **tidak masuk backup production** karena API/CLI production tidak memasang artifact provider.
5. **Audit/evidence memang tumbuh tak terbatas, tetapi itu konsekuensi desain tamper-evidence.** Schema v25 memiliki 111 user tables dan 124 trigger; 51 tabel memiliki kombinasi trigger update-restricting dan delete-blocking, dengan tingkat immutability berbeda per domain. `audit_events`, fraud evidence/findings/reviews, movement/journal/sale/payment/receivable/opname/return facts tidak boleh dihapus in-place. Retensi row-level ad-hoc bukan opsi aman.
6. **Klaim round-1 tentang exact-stock full-scan sudah stale dan dikoreksi.** `movement_stock_exact` masih ada sebagai compatibility/audit view, tetapi checkout current memakai `exactStockUnitsAt` di `src/stock-exact.ts` dengan dua signed branch `(from_loc, qty_scaled<0)` dan `(to_loc, qty_scaled>0)`; keduanya memakai index movement per item/lokasi. Bottleneck write-path yang tersisa adalah audit-write linear dan cost evidence per item, bukan full-scan global exact stock.
7. **Fraud scan tetap scaling blocker utama.** Pada schema v25 dataset 100k sales, satu manual scan memakan **8,86 s** dan heap-used naik **±535,7 MB** setelah return, karena `readFacts` tetap membaca seluruh fact tables termasuk semua audit events. Checkpoint highwater disimpan tetapi tidak digunakan untuk membatasi input scan. Ini adalah masalah arsitektur akses data, bukan alasan menghapus evidence.
8. **Retensi backup kini sudah punya CLI rotation, tetapi masih terbatas.** `backup retention` ada di `src/backup/cli.ts` dan policy default-nya interval 48 jam + 7 daily + 4 weekly + 12 monthly. Namun protected off-device copy/export masih retired/not activated, `backup.retention_hold` masih `reserved-future`, dan kind `pre_update`/`pre_restore`/drill evidence tidak pernah dipruning otomatis.

Rekomendasi tertinggi tidak berubah: **pertahankan immutable evidence di live DB; kendalikan biaya melalui backup-package lifecycle, rancang lifecycle attachment external bytes, dan perbaiki fraud/audit data access**. Jangan memulai dengan purge data operasional.

## 1. Metode, evidence, dan batasan

### 1.1 Pengukuran round-2 yang baru

Lane ini membuat database baru dari harness production-scale pada schema current:

- schema: `PRAGMA user_version = 25`;
- profile: seed `20260331`, 10.000 items, 500 customers, 3 locations, 100.000 sales selama 120 hari, credit sale setiap sale ke-12, 3 opname sessions × 50 lines, 1.000 transfer pairs;
- dataset digest: `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`;
- file live: **310.964.224 byte**; `VACUUM INTO` snapshot: **297.734.144 byte**;
- `page_size=4096`, `page_count=75.919`, `freelist_count=0`, `quick_check=ok`;
- count utama: 100.000 sale documents, 173.895 movements, 105.153 journal entries, 523.793 journal lines, 141.745 fraud sale-line evidence rows, 100.000 payment allocations, 8.333 receivable documents, 5.000 receivable payment documents.

Pengukuran tambahan pada copy database v25:

| probe | hasil current |
|---|---:|
| insert 1.000 audit events production-like melalui `writeAuditEvent` | **675,84 byte/row** termasuk table+index |
| `SELECT MAX(occurred_at)` pada ±100k audit rows | p50 **25,92 ms** |
| satu `writeAuditEvent` pada ±100k audit rows | p50 **32,66 ms** |
| satu manual `runFraudScan` pada 100k sales | **8.863 ms**, RSS delta **646,99 MB**, heap-used delta **535,72 MB** |
| direct probe `posting_requests` sale-line/document realistic | **229,38 byte/line-row** dan **507,49 byte/document-row** ⇒ **±832,62 byte/sale** pada 1,417 lines/sale |
| findings yang ter-insert pada scan tersebut | 6 findings; repeat findings tetap deduplicated |

### 1.2 Evidence round-1 yang masih dipakai

Round-1 mengukur scaling linear 100k→200k sales:

```text
snapshot_bytes ≈ 14.970.880 + sales × 2.806,4
```

Setelah schema v25 diukur, fixed overhead schema/config naik sekitar 2,0 MiB. Model yang dipakai dokumen ini adalah versi anchored-current:

```text
core_snapshot_bytes ≈ 17.094.144 + sales × 2.806,4
```

Karena perbedaan fixed overhead hanya ±0,7% pada 100k sales dan slope per-sale mendominasi proyeksi multi-year, evidence round-1 tetap berguna sebagai slope. Angka v25 current menggantikan baseline absolut.

### 1.3 Batasan penting

1. **Harness bypass service layer** untuk sebagian besar sales. Karena itu harness hanya memiliki sedikit audit events, nol `posting_requests`, dan tidak mereproduksi semua audit production, fraud findings, attachments, return/refund, dan reminder traffic. Byte/row tabel fact aktual tetap terukur; rate operasional adalah model eksplisit.
2. **Audit rate 1,5 event/sale adalah planning assumption**, bukan telemetry production. Lower bound write-critical adalah sekitar 1,08 event/sale bila 1/12 sales adalah credit sale; sensitive reads, login/logout, drawer operations, approvals, returns, backup, dan attachment access dapat menaikkan rate. Sensitivitas threshold dihitung pada 1,1–2,0 event/sale.
3. **Attachment distribution adalah skenario**, bukan pengukuran: 10% sales memiliki satu attachment rata-rata 250 KB. Kamera/resolusi nyata dapat mengubah total beberapa kali lipat.
4. **Fraud scan memory adalah delta sesudah return**, bukan peak exact, karena scan sinkron menghalangi sampling event-loop. Peak dapat lebih tinggi.
5. **Pengukuran dilakukan pada Windows single-machine loopback** dan copy database. Berguna untuk orde besaran serta scaling shape, bukan SLA hardware.
6. Exact-only retirement/migration dapat mengubah byte/row di masa depan bila kolom legacy REAL benar-benar retired. Dokumen ini mengukur **schema production current v25 dual-write/compatibility**, bukan post-retirement hypothetical.

## 2. Byte-per-row aktual schema v25

### 2.1 Object dominan pada 100k sales

`dbstat` current, termasuk index implicit `sqlite_autoindex_*`:

| object | rows | table+index bytes | byte/row non-zero | share file live |
|---|---:|---:|---:|---:|
| `accounting_journal_lines` | 523.793 | 119.877.632 | 228,9 | 38,6% |
| `accounting_journal_entries` | 105.153 | 60.952.576 | 579,7 | 19,6% |
| `movements` | 173.895 | 56.299.520 | 323,8 | 18,1% |
| `sale_documents` | 100.000 | 22.876.160 | 228,8 | 7,4% |
| `payment_allocations` | 100.000 | 16.166.912 | 161,7 | 5,2% |
| `fraud_sale_line_evidence` | 141.745 | 10.215.424 | 72,1 | 3,3% |
| `fraud_sale_payment_evidence` | 100.000 | 6.578.176 | 65,8 | 2,1% |
| `receivable_documents` | 8.333 | 5.451.776 | 654,2 | 1,8% |
| `receivable_payment_documents` | 5.000 | 2.887.680 | 577,5 | 0,9% |
| `stock_balance_projection` | 30.000 | 2.174.976 | 72,5 | 0,7% |

Tiga besar — journal lines, journal entries, movements — menyumbang sekitar **76%** file live. Tujuh object pertama menyumbang sekitar **94%**. Karena itu purge tabel kecil tidak berarti terhadap kapasitas, tetapi tetap dapat merusak evidence chain. Tabel lengkap seluruh 111 user tables ada di appendix A. Perbedaan penting dari draft awal probe: index implicit SQLite dihitung; tanpa itu total `dbstat` under-report ±50 MB.

### 2.2 Marginal metadata yang tidak muncul natural di harness

| object | marginal terukur | catatan |
|---|---:|---|
| `audit_events` | **675,84 byte/event** | round-2 v25, payload sale-posted production-like termasuk hash payload dan index |
| `posting_requests` | **±832,62 byte/sale** | round-2 v25: 507,49 byte/document row + 1,41745 × 229,38 byte/line row; harness direct-seed tidak memuat rows ini |
| `fraud_findings` | ±491,5 byte/finding | probe round-1; schema finding inti tidak berubah material |
| `fraud_finding_sources` | ±203,4 byte/source | round-1; biasanya 1–3 sources/finding |
| `fraud_finding_reviews` | >135,2 byte/review round-1 | schema v25 menambah `audit_event_id` NOT NULL dan lineage/quarantine; delta kecil tetapi belum diukur ulang |
| metadata attachment lengkap | ±1.830 byte/attachment | 1 blob + 1 attachment + 1 link + 2 events; round-1 |
| external attachment bytes | skenario 250.000 byte/file | ±137× metadata SQLite per file |

`fraud_finding_reviews_quarantine` baru di v25. Ia bukan jalur normal, tetapi tumbuh bila lineage review tidak dapat direkonsiliasi saat migration; volumenya tidak material dibanding sales facts.

## 3. Model volume operasional dan proyeksi 1/3/5 tahun

### 3.1 Asumsi volume realistis

| dimensi | asumsi dasar | alasan/anchor |
|---|---:|---|
| hari operasi | 330 hari/tahun | toko kecil umumnya tidak 365 hari penuh |
| sales small/base/high | 150 / 300 / 600 per hari | base small-medium sibuk; high stress untuk kapasitas |
| credit sale | 1 dari 12 sales | sama dengan harness; sekitar 8,3% sales |
| item/payment lines | mengikuti harness | 1,417 sale-line movements dan 1 payment allocation per sale rata-rata |
| transfer stock | sekitar 1% dari sales volume | harness: 1.000 transfer pairs untuk 100k sales/120 hari |
| opname | bulanan per lokasi atau setara harness | harness: 3 sessions × 50 lines/120 hari; kecil dibanding sales |
| audit events | central 1,5/sale; sensitivitas 1,1–2,0 | 1 sale audit minimum + credit/security/admin/read-sensitive noise |
| fraud scan | manual/periodic, bukan continuous | scheduler exported tetapi tidak ditemukan dipasang di production `src`; defaultnya 60 detik bila suatu hari dipasang |
| fraud findings | 10–100 unique findings/tahun | sangat tergantung threshold dan anomaly; dedup mencegah repeat finding identik |
| attachment | 10% sales × 1 file × 250 KB | skenario kapasitas, bukan telemetry |

Coefficient 2.806 byte/sale sudah memuat campuran sales, transfer, opname, accounting journal, fraud sale evidence, dan piutang pada proporsi harness. Opname/transfer pada tingkat realistis tidak di-double-count.

### 3.2 Formula realistic database

```text
realistic_db_bytes ≈
  17.094.144
  + sales × 2.806,4                 ; core operational + accounting facts
  + sales × audit_rate × 675,84     ; audit events production-like
  + sales × 832,62                  ; posting_requests: document + sale-line idempotency rows
  + sales × 0,10 × 1.830            ; metadata attachment untuk 10% sales
```

Central `audit_rate=1,5` menghasilkan slope sekitar **4.836 byte/sale**. Audit sensitive read yang ramai dapat membuat rate lebih tinggi.

### 3.3 Proyeksi database dan attachment

| skenario | horizon | sales | core DB no-audit | realistic DB central | satu database-only backup package ≈2× realistic DB | external attachment bytes |
|---|---:|---:|---:|---:|---:|---:|
| small | 1 tahun | 49.500 | 148,8 MiB | 244,6 MiB | 489,2 MiB | 1,15 GiB |
| small | 3 tahun | 148.500 | 413,7 MiB | 701,1 MiB | 1,37 GiB | 3,46 GiB |
| small | 5 tahun | 247.500 | 678,7 MiB | 1,13 GiB | 2,26 GiB | 5,76 GiB |
| base | 1 tahun | 99.000 | 281,3 MiB | 472,9 MiB | 945,7 MiB | 2,31 GiB |
| base | 3 tahun | 297.000 | 811,2 MiB | 1,35 GiB | 2,71 GiB | 6,92 GiB |
| base | 5 tahun | 495.000 | 1,31 GiB | 2,25 GiB | 4,49 GiB | 11,53 GiB |
| high | 1 tahun | 198.000 | 546,2 MiB | 929,4 MiB | 1,82 GiB | 4,61 GiB |
| high | 3 tahun | 594.000 | 1,57 GiB | 2,69 GiB | 5,38 GiB | 13,83 GiB |
| high | 5 tahun | 990.000 | 2,60 GiB | 4,47 GiB | 8,95 GiB | 23,05 GiB |

Interpretasi: live database masih moderat; satu backup package jauh lebih besar daripada margin pertumbuhan harian; attachment external bytes melampaui database inti jauh lebih awal. Jika artifact external bytes suatu hari masuk setiap backup tanpa dedup/incremental artifact strategy, total backup storage berlipat lagi. Saat ini production create-backup tidak memasang artifact provider, sehingga package production database-only dan attachment bytes tidak tercakup.


### 3.4 Proyeksi row-count operasional base scenario

Untuk base 99.000 sales/tahun, harness-scaled row growth adalah:

| stream | tahun-1 | tahun-5 | catatan |
|---|---:|---:|---|
| sale documents / payment allocations | ±99.000 / tahun masing-masing | ±495.000 masing-masing | satu payment allocation rata-rata per sale pada harness |
| sale-line fraud evidence | ±140.328 | ±701.638 | 1,417 lines/sale |
| movements total | ±172.156 | ±860.780 | termasuk sale lines, transfer, adjustment/opname pada mix harness; opening stock awal tidak linear selamanya |
| journal entries / lines | ±104.101 / ±518.555 | ±520.507 / ±2,59 juta | driver storage terbesar |
| receivable documents | ±8.250 | ±41.248 | 1/12 sales |
| receivable payment documents | ±4.950 | ±24.750 | rasio harness 5.000 payment per 8.333 documents; perilaku pelunasan nyata dapat berbeda |
| audit events central | ±148.500 | ±742.500 | 1,5 event/sale; lower bound ±1,08/sale |
| posting requests | ±239.328 | ±1.196.638 | 1 document row + 1,417 line rows per sale; idempotency evidence production |
| fraud scan runs | 52–330/tahun untuk weekly/daily manual | 260–1.650 | bila scheduler 60 detik diaktifkan: ±525.600/tahun; jangan aktifkan sebelum scan incremental |
| unique fraud findings | 10–100/tahun | 50–500 | storage findings+sources+reviews masih orde ratusan KB sampai beberapa MB, jauh di bawah sale evidence |
| attachments | ±9.900 files | ±49.500 files | 10% sales; external bytes dominan |
| transfer pairs | ±990 pairs/tahun | ±4.950 pairs | asumsi 1% sales; dua movement rows per pair |
| opname | ±36 sessions / ±1.800 lines/tahun | ±180 sessions / ±9.000 lines | asumsi bulanan per lokasi, 50 lines/session; bahkan bila frekuensi berbeda, kontribusinya kecil |

Angka receivable/opname/transfer adalah model kapasitas, bukan accounting forecast. Yang penting untuk retensi: fraud findings sendiri bukan driver storage; sale evidence, journal, movement, audit events, dan attachment bytes-lah yang material.


## 4. Threshold 1/5/10 GB

Tabel berikut memakai realistic DB central 1,5 audit event/sale. Rentang sensitivitas memakai 1,1–2,0 event/sale.

| threshold realistic DB | sales central | base 300/day central | high 600/day central | rentang base | rentang high |
|---|---:|---:|---:|---:|---:|
| 1 GiB | ±219.000 sales | **2,2 tahun** | **1,1 tahun** | 2,1–2,3 tahun | 1,0–1,2 tahun |
| 5 GiB | ±1,11 juta sales | **11,2 tahun** | **5,6 tahun** | 10,4–11,8 tahun | 5,2–5,9 tahun |
| 10 GiB | ±2,22 juta sales | **22,4 tahun** | **11,2 tahun** | 20,9–23,7 tahun | 10,5–11,9 tahun |

Artinya: 1 GB adalah milestone dekat untuk toko sibuk multi-year; 5 GB bukan masalah 5 tahun untuk volume single-store; 10 GB hanya relevan untuk high-volume >1 juta sales atau audit/attachment metadata jauh lebih padat. Ini ukuran database, bukan total storage operasional. Backup rotation, restore scratch, vacuum staging, dan attachment objects dapat melampaui threshold disk jauh lebih awal.

## 5. Backup package, copy gap, dan attachment storage

### 5.1 Amplifikasi backup database-only

`createProtectedBackup` menulis plaintext snapshot melalui `VACUUM INTO`, encrypted payload `.ksbrpkg`, manifest v2, signature, dan metadata inventory/protection. Manifest menyatakan `database_only_no_external_bytes_claimed` bila tidak ada artifact provider. Karena plaintext snapshot tetap disimpan bersama payload encrypted:

```text
package_bytes ≈ 2 × realistic snapshot/database bytes + manifest/signature
```

Policy rotation default current: interval 48 jam, 7 daily, 4 weekly, 12 monthly. Upper bound konservatif 23 package sebesar ukuran akhir base tahun-5:

```text
23 × 4,49 GiB/package ≈ 103,3 GiB
```

Package lama sebenarnya lebih kecil karena database tumbuh; angka ini ceiling untuk disk planning.

### 5.2 Perubahan current dibanding round-1

Round-1 menyatakan retirement belum terekspos CLI. Itu sudah stale: command `backup retention` sekarang ada dan menjalankan `planBackupRetentionRotation` + `executeBackupRetentionRotation` dengan owner capability serta audit/custody evidence. Yang tetap terbatas:

1. `copy` dan `verify-copy` plaintext path retired; protected off-device copy packaging masih “not activated”.
2. permission `backup.export` masih `reserved-future`.
3. `backup.retention_hold` masih `reserved-future`, walaupun lifecycle investigation/custody hold dibaca fail-closed.
4. backup kind `pre_update`, `pre_restore`, dan drill evidence tidak pernah dihapus automatic rotation.
5. newest verified backup dan backup tanpa successor verified tidak boleh dipruning.

Jadi retention backup sudah operasional sebagai substrate/CLI, tetapi belum lengkap sebagai disaster-recovery copy lifecycle off-device. Urutan aman: pastikan copy/export/restore path disetujui dulu, baru pruning agresif.

### 5.3 Attachment bytes tidak hilang lewat tombstone

Attachment external bytes berada di object store terpisah dengan default quota **5 GiB**. Metadata database immutable. `attachment.tombstone` hanya mengubah status dan menulis event/audit; ia tidak menghapus blob fisik. Artifact index bahkan menyatakan tombstoned attachment masih mereferensikan blob dan evidence bytes harus dipertahankan. Permission `attachment.purge` masih `reserved-future`.

Konsekuensi:

- tombstone mengurangi exposure operasional, **bukan storage**;
- dedup content-addressed membantu file identik, tetapi tidak membantu foto nota yang unik;
- quota 5 GiB dapat tercapai sekitar 20.000 file × 250 KB — setara ±200k sales pada asumsi 10% sales dengan attachment, atau sekitar akhir tahun-2 base;
- production backup database-only tidak mencakup object bytes, sehingga owner perlu kebijakan copy/backup artifact terpisah sebelum purge apapun dibahas.


### 5.4 Operabilitas backup/restore yang sudah terukur

Evidence round-1 pada snapshot historical masih berguna untuk orde operasi, walau schema-nya v23/v24:

| operasi | 100k sales / ±281,9 MiB snapshot | 200k sales / ±549,5 MiB snapshot |
|---|---:|---:|
| backup create | 4,405 s | 7,202 s |
| protected verify | 0,608 s | 0,824 s |
| protected restore drill | belum diukur langsung | 25,524 s |

Pada realistic DB base tahun-5 ±2,25 GiB, extrapolasi linear kasar menempatkan backup create orde 25–35 detik dan restore drill orde sekitar 2 menit, sebelum overhead artifact/IO nyata. Masih feasible untuk maintenance window, tetapi disk scratch dan package history harus direncanakan.


## 6. Inventory unbounded vs bounded

### 6.1 Unbounded operational/evidence tables

Kelompok ini tumbuh dengan transaksi/events. Mayoritas trigger-immutable dan tidak boleh dipurge in-place:

- sales/payment/inventory: `sale_documents`, `movements`, `payment_allocations`, `posting_requests`;
- accounting: journal entries/lines serta settlement/drawer evidence;
- receivables: documents, payment documents/tenders/allocations, followups, reminder runs/outbox/deliveries/snoozes;
- returns/refunds: return docs/lines/reversals, refund allocations/claims;
- opname/adjustment: sessions/lines/count observations/interim movements/adjustments/reversals;
- security/audit: `audit_events`, approvals, auth sessions/login-throttle state yang berumur panjang;
- fraud: sale line/payment evidence, scan runs, findings, sources, reviews, review quarantine;
- attachments: blobs, metadata, links, events;
- customer lifecycle: credit evaluations, manual hold events, merge plans/members;
- backup/restore/continuity: inventory, payload protection, verifications, copies/package metadata, custody events, drill runs, catalog anchors, restore incarnations/security evidence/continuity states.

`fraud_scan_runs` kecil per row, tetapi bila scheduler default 60 detik suatu hari dipasang production, tabel ini bertambah ±1.440 rows/hari atau ±525.600 rows/tahun bahkan tanpa finding. Saat ini pemanggilan `startFraudScanScheduler` tidak ditemukan di production `src` selain tests; itu harus tetap demikian sampai scan incremental.

`posting_requests` berbeda dari facts lain: tabel ini **tidak** memiliki trigger no-delete/no-update, tetapi tetap jangan diperlakukan sebagai cache bebas-hapus. Row ini adalah replay boundary idempotency; menghapusnya dapat mengubah retry lama dari “kembalikan cached result” menjadi eksekusi ulang atau error constraint di tabel turunan. Jika suatu hari ingin expire idempotency rows, perlu spec eksplisit tentang horizon retry, constraint backstop di child tables, export hash, dan behavior replay-after-expiry.

### 6.2 Bounded/slow-changing tables

Catalog/master/config bukan driver utama: items, customers, locations, banks, payment channels, auth roles/users/devices, accounting accounts/posting rules, credit policies, fraud policy versions, counter/control singletons, backup key epochs/config. Derived projections (`stock_balance_projection`, `receivable_outstanding_projection`) bukan evidence retention unit; mereka dapat direbuild/validated dari immutable facts.

### 6.3 Apa yang aman diretensi sekarang

| kandidat | aman sekarang? | alasan |
|---|---|---|
| superseded backup packages | **ya, dengan owner evidence-first flow** | satu-satunya unit retensi yang sudah punya all-or-nothing custody evidence dan CLI rotation |
| derived projections | bukan retensi | dapat rebuild/repair, tetapi bukan evidence archive |
| expired auth sessions/throttle rows | kandidat hygiene kecil | tidak material untuk kapasitas; keputusan security/forensik tetap perlu spec |
| reminder operational rows lama | kandidat fase lanjut | volume kecil; perlu export/spec karena berkaitan komunikasi piutang |
| attachment external bytes | **belum** | tombstone tidak delete bytes; `attachment.purge` reserved-future; backup/copy artifact belum production-ready |
| attachment metadata rows | **tidak** | upload fields/links/events immutable dan rows no-delete; lifecycle review/tombstone fields memang intentionally updatable. Storage-nya kecil dibanding file bytes |
| `audit_events` | **tidak** | append-only evidence; jangan DELETE |
| fraud evidence/findings/reviews | **tidak** | dedup, investigasi, dan tamper-evidence bergantung pada history |
| movements/journal/sale/payment/receivable/opname/return facts | **tidak** | source of truth dan trigger-immutable |

Kesimpulan inventory: **retensi database inti bukan tuas aman saat ini**. Tuas aman adalah backup-package lifecycle dan desain artifact lifecycle baru.

## 7. Scaling operational paths — koreksi round-2

### 7.1 Exact stock: klaim full-scan round-1 sudah tidak current

Round-1 menyatakan checkout exact availability full-scan seluruh `movements` melalui `movement_stock_exact`. Pada current HEAD, jalur posting memanggil `exactStockUnitsAt` dari `src/stock-exact.ts`:

```sql
(SELECT COALESCE(SUM(qty_scaled), 0)
 FROM movements WHERE item_id=? AND from_loc=? AND qty_scaled < 0)
+
(SELECT COALESCE(SUM(qty_scaled), 0)
 FROM movements WHERE item_id=? AND to_loc=? AND qty_scaled > 0)
```

`EXPLAIN QUERY PLAN` pada database v25:

```text
SEARCH movements USING INDEX movements_item_location_idx (item_id=? AND from_loc=?)
SEARCH movements USING INDEX movements_item_id_idx (item_id=?)
```

Cabang kedua belum memakai composite ideal `(item_id,to_loc)` karena `to_loc` bukan kolom kedua di `movements_item_location_idx(item_id,from_loc,to_loc)`, tetapi tetap selective per item melalui `movements_item_id_idx`. Ini jauh lebih baik daripada full-scan global. Rekomendasi round-1 direvisi: pertimbangkan index `(item_id,to_loc)` atau exact projection bila density per item tinggi, dan ukur ulang checkout end-to-end karena bottleneck bergeser.

### 7.2 Cost evidence masih scan movement history per item

`averageCostEvidence` membaca semua rows `movements` untuk satu item:

```sql
SELECT qty, unit_cost FROM movements WHERE item_id=?
```

Query menggunakan `movements_item_id_idx`, jadi bukan whole-database scan. Tetapi biayanya linear terhadap movement count item tersebut. Pada 10k items dan volume merata ini kecil; pada fast-moving SKU multi-year, biaya checkout item itu akan tumbuh. Solusinya projection cost/balance yang dapat direkonsiliasi, bukan penghapusan movements.

### 7.3 Audit write linear tax masih current

`writeAuditEvent` masih menjalankan `SELECT MAX(occurred_at) AS maxAt FROM audit_events` untuk clock-rollback detection. Query planner memakai covering index `audit_events_actor_idx`, tetapi tetap scan index yang tumbuh linear.

Pengukuran v25 pada ±100k audit rows:

- `MAX(occurred_at)` p50 **25,92 ms**;
- `writeAuditEvent` p50 **32,66 ms**.

Dengan extrapolasi linear kasar, 50 ms/event tercapai sekitar **150k–200k audit rows** pada mesin probe ini. Pada base 99k sales/tahun dan 1,5 event/sale, audit rows tahun-5 ±742k, sehingga audit write dapat menjadi puluhan hingga >100 ms per event. Composite operations yang menulis beberapa audit events membayar kelipatannya.

### 7.4 Fraud scan full-fact scan masih current dan lebih berbahaya

`runFraudScan` memanggil `readFacts`, yang masih membaca seluruh cash sessions, sale-line evidence, movements, sale documents, payment allocations, audit events, returns, refund allocations, dan refund claims. Highwater checkpoint ditulis ke `fraud_checkpoints`, tetapi tidak dipakai untuk filter query. Hasil v25 100k sales:

```text
wall time:       8.863 ms
inserted:        6 findings
heap delta:      ±535,7 MB setelah return
RSS delta:       ±647,0 MB setelah return
```

Dengan extrapolasi linear kasar terhadap fact rows:

- base 3 tahun (~297k sales): scan orde **25–30 s** dan heap delta orde **1,5–1,8 GB**;
- base 5 tahun (~495k sales): scan orde **40–45 s** dan heap delta orde **2,5–3,0 GB** sebelum audit production penuh;
- high 5 tahun (~990k sales): scan orde **80–90 s** dan heap delta berpotensi melampaui practical heap Node, apalagi bila audit rows production ikut dibaca.

Deduplication mencegah duplicate findings, tetapi tidak membuat scan incremental. Scheduler default exported adalah 60 detik; untungnya tidak terlihat dipasang production. Mengaktifkannya pada dataset besar akan menjadi continuous memory/CPU denial-of-service operasional. Ini implementation risk yang didokumentasikan, bukan diperbaiki lane ini.

### 7.5 Read endpoints

Evidence round-1/perf lanes menunjukkan read endpoints yang sudah indexed/projection masih punya headroom di 200k sales. Audit ini tidak menemukan alasan mengubah kesimpulan kapasitas utama. Risiko paling awal adalah write/audit/fraud batch; trial balance/income statement linear tetapi threshold-nya jauh lebih longgar.

## 8. Strategi retensi/arsip yang direkomendasikan owner

### Fase 0 — sekarang: jangan purge, ukur dan pagari kapasitas

1. Tetapkan policy eksplisit: immutable evidence live DB **tidak dihapus**.
2. Monitor bulanan: file bytes, page count/freelist, `dbstat` top-20, audit row count/rate, fraud scan duration/RSS, backup package count/bytes, attachment object-store bytes/quota.
3. Disk planning minimum: `live DB + satu backup package + satu restore scratch + 20% headroom`. Pada base tahun-5 realistic DB ±2,25 GiB, package ±4,49 GiB dan scratch ±2,3 GiB; siapkan sekitar **11–12 GiB free** hanya untuk database lifecycle, belum termasuk attachment objects dan package history.
4. Restore drill hanya maintenance window; jangan ad-hoc siang hari pada database multi-GB.

### Fase 1 — 0–6 bulan: backup rotation dengan copy prerequisite

1. Gunakan/uji `backup retention` dry-run terlebih dahulu; execution hanya owner-explicit dengan reason.
2. Sebelum pruning nyata, pastikan ada successor verified dan salinan recovery terpisah. Selama protected off-device copy/export masih not activated, pruning lokal meningkatkan concentration risk.
3. Pertahankan policy awal 7 daily + 4 weekly + 12 monthly, tetapi hitung disk ceiling memakai upper bound package pada ukuran akhir.
4. Jangan mengubah treatment `pre_update`/`pre_restore`/drill evidence; mereka sengaja never automatic delete.
5. Tambahkan yearly/fiscal closing retention sesuai kewajiban pajak/akuntansi owner; policy saat ini belum memiliki bucket yearly.

### Fase 1 paralel — perbaiki access scaling, bukan purge facts

1. **Fraud scan incremental/windowed** memakai highwater/projection agar tidak membaca seluruh fact tables/audit history ke memory.
2. **Audit max lookup** melalui index monotonic khusus atau checkpoint tamper-aware agar tidak scan seluruh history per event.
3. **Cost/stock projection** untuk hot SKU; pertimbangkan index `(item_id,to_loc)` atau projection exact bila evidence query plan membutuhkannya.
4. Tambahkan budget formal checkout write end-to-end dan fraud scan di scale rehearsal.

### Fase 2 — 6–18 bulan: archive/export read-only dan lifecycle attachment bytes

1. Buat cold export analytical per bulan/tahun dengan manifest hash, row counts, schema version, id/time range, generation/cutover state, dan referential coverage. Live DB tetap mempertahankan original rows.
2. Gunakan cold export untuk reporting/investigasi offline; jangan jadikan export alasan menghapus immutable live facts.
3. Rancang spec lifecycle attachment external bytes: kapan quarantined/tombstoned bytes boleh dipurge, bagaimana artifact references diverifikasi, custody evidence purge, dedup/copy/restore semantics, dan legal/fiscal retention.
4. Sampai spec itu ada, perlakukan tombstone sebagai access control, bukan storage reclamation.

### Fase 3 — hanya jika DB benar-benar menjadi masalah

Jangan menambah DELETE row-level ke immutable tables. Bila hardware benar-benar tidak mampu, pertimbangkan generation partition append-only: generation lama tetap immutable/read-only; opening stock, outstanding receivables, account balances, customer/item refs, dan audit/fraud chain anchors hash-linked ke closing generation lama; query lintas periode explicit; reconciliation proof wajib sebelum cutover. Ini migration/spec besar, bukan operasi retensi rutin.

### Vacuum/integrity

1. Jangan vacuum rutin hanya karena umur data.
2. `quick_check` berkala; `integrity_check` pada maintenance besar/sebelum migration.
3. Vacuum live hanya setelah reclamation signifikan atau sebelum archival/migration, dengan backup verified dan free disk memadai.
4. Backup `VACUUM INTO` sudah menghasilkan snapshot compact tanpa mengubah live file.

## 9. Rekomendasi akhir owner

1. **Jangan purge row-level database inti sekarang.** Bahkan high scenario 5 tahun masih ±4,47 GiB realistic DB; evidence value lebih besar daripada reclaim kecil.
2. **Jadikan backup package unit retensi utama**, tetapi jangan pruning agresif sebelum off-device copy/export dan restore governance jelas.
3. **Rancang attachment lifecycle sekarang.** Attachment bytes akan menekan quota/disk jauh sebelum database inti; default 5 GiB quota dapat habis sekitar akhir tahun-2 base pada asumsi dokumen ini.
4. **Perbaiki fraud scan sebelum volume mencapai ratusan ribu sales.** Ini scaling blocker paling nyata; retensi data bukan solusinya.
5. **Perbaiki audit write max scan.** Pada multi-year base, audit write akan menjadi tax puluhan–ratusan ms pada banyak operasi bila tidak diubah.
6. **Pertahankan periodic restore drill.** Pada proyeksi 5 tahun, database masih orde single-digit GiB sehingga drill feasible dalam maintenance window.
7. **Ukur telemetry production-like berikutnya:** audit events per sale/action, attachment-per-sale dan byte distribution, fraud scan cadence/finding rate, hot-SKU movement density, serta checkout write latency end-to-end pada schema current.

Keputusan praktisnya: arsitektur current membutuhkan **data-access scaling + backup/artifact lifecycle discipline**, bukan “hapus data lama”. Retensi row-level baru layak dibahas setelah ada generation/archive design yang membuktikan tamper-evidence end-to-end melalui spec tersendiri.

## 10. Verifikasi lane

Verifikasi yang dilakukan lane ini:

- database v25 100k sales berhasil dibuat deterministik dan `quick_check=ok`;
- `dbstat` dihitung ulang termasuk implicit SQLite autoindexes;
- probe audit dan fraud scan dilakukan pada copy database, bukan database sumber;
- query plan exact-stock/audit diverifikasi langsung pada database v25;
- tidak ada file `src/`, `scripts/`, `package.json`, atau `package-lock.json` yang diubah.

## Appendix A — byte/row seluruh user tables schema v25

Dataset: 100k sales deterministic production-scale. Byte adalah table+index dari `dbstat`; tabel kosong tetap memiliki page/index baseline sehingga byte/row ditampilkan `n/a`.

| tabel | rows | table bytes | index bytes | total bytes | byte/row non-zero |
|---|---:|---:|---:|---:|---:|
| `accounting_journal_lines` | 523.793 | 60.633.088 | 59.244.544 | 119.877.632 | 228,9 |
| `accounting_journal_entries` | 105.153 | 39.677.952 | 21.274.624 | 60.952.576 | 579,7 |
| `movements` | 173.895 | 33.562.624 | 22.736.896 | 56.299.520 | 323,8 |
| `sale_documents` | 100.000 | 17.113.088 | 5.763.072 | 22.876.160 | 228,8 |
| `payment_allocations` | 100.000 | 9.519.104 | 6.647.808 | 16.166.912 | 161,7 |
| `fraud_sale_line_evidence` | 141.745 | 10.215.424 | 0 | 10.215.424 | 72,1 |
| `fraud_sale_payment_evidence` | 100.000 | 6.578.176 | 0 | 6.578.176 | 65,8 |
| `receivable_documents` | 8.333 | 2.846.720 | 2.605.056 | 5.451.776 | 654,2 |
| `receivable_payment_documents` | 5.000 | 1.867.776 | 1.019.904 | 2.887.680 | 577,5 |
| `stock_balance_projection` | 30.000 | 1.789.952 | 385.024 | 2.174.976 | 72,5 |
| `receivable_outstanding_projection` | 8.333 | 909.312 | 638.976 | 1.548.288 | 185,8 |
| `receivable_payment_allocations` | 5.000 | 671.744 | 749.568 | 1.421.312 | 284,3 |
| `receivable_payment_tenders` | 5.000 | 544.768 | 630.784 | 1.175.552 | 235,1 |
| `items` | 10.000 | 614.400 | 507.904 | 1.122.304 | 112,2 |
| `customers` | 500 | 188.416 | 90.112 | 278.528 | 557,1 |
| `cash_sessions` | 360 | 110.592 | 36.864 | 147.456 | 409,6 |
| `inventory_adjustments` | 150 | 65.536 | 65.536 | 131.072 | 873,8 |
| `customer_credit_policies` | 500 | 86.016 | 16.384 | 102.400 | 204,8 |
| `accounting_counterparties` | 500 | 65.536 | 16.384 | 81.920 | 163,8 |
| `stock_opname_count_observations` | 150 | 57.344 | 24.576 | 81.920 | 546,1 |
| `stock_opname_lines` | 150 | 32.768 | 16.384 | 49.152 | 327,7 |
| `refund_allocations` | 0 | 4.096 | 24.576 | 28.672 | n/a |
| `sales_return_documents` | 0 | 4.096 | 24.576 | 28.672 | n/a |
| `sales_return_lines` | 0 | 4.096 | 24.576 | 28.672 | n/a |
| `sales_return_reversals` | 0 | 4.096 | 24.576 | 28.672 | n/a |
| `auth_role_permissions` | 174 | 12.288 | 12.288 | 24.576 | 141,2 |
| `inventory_adjustment_reversals` | 0 | 4.096 | 20.480 | 24.576 | n/a |
| `stock_opname_sessions` | 3 | 4.096 | 20.480 | 24.576 | 8192,0 |
| `attachments` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `backup_copy_packages` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `backup_inventory` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `fraud_findings` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `receivable_document_cancellations` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `refund_repayment_claims` | 0 | 4.096 | 16.384 | 20.480 | n/a |
| `accounting_drawer_variance_decisions` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `accounting_opening_balance_batches` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `accounting_posting_rule_lines` | 83 | 12.288 | 4.096 | 16.384 | 197,4 |
| `accounting_posting_rule_sets` | 14 | 4.096 | 12.288 | 16.384 | 1170,3 |
| `accounting_settlement_evidence` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `attachment_links` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `audit_events` | 1 | 4.096 | 12.288 | 16.384 | 16384,0 |
| `backup_copies` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `backup_key_epochs` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `customer_contact_persons` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `customer_tiers` | 1 | 4.096 | 12.288 | 16.384 | 16384,0 |
| `receivable_followups` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `receivable_reminder_outbox_items` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `receivable_reminder_recipients` | 0 | 4.096 | 12.288 | 16.384 | n/a |
| `accounting_channel_custody_versions` | 3 | 4.096 | 8.192 | 12.288 | 4096,0 |
| `approvals` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `attachment_blobs` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `attachment_events` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `auth_device_enrollments` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `auth_roles` | 3 | 4.096 | 8.192 | 12.288 | 4096,0 |
| `auth_sessions` | 1 | 4.096 | 8.192 | 12.288 | 12288,0 |
| `auth_users` | 1 | 4.096 | 8.192 | 12.288 | 12288,0 |
| `backup_catalog_anchors` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `backup_catalog_configs` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `backup_key_custody_attestations` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `backup_payload_protection` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `backup_protected_verifications` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `continuity_markers` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `customer_credit_evaluations` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `customer_manual_hold_events` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `customer_merge_plans` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `customer_types` | 2 | 4.096 | 8.192 | 12.288 | 6144,0 |
| `first_trusted_device_ceremonies` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `fraud_checkpoints` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `fraud_finding_sources` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `locations` | 3 | 4.096 | 8.192 | 12.288 | 4096,0 |
| `receivable_reminder_deliveries` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `receivable_reminder_pairing_codes` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `receivable_reminder_runs` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `receivable_reminder_snoozes` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `restore_incarnations` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `restore_security_evidence` | 0 | 4.096 | 8.192 | 12.288 | n/a |
| `accounting_accounts` | 19 | 4.096 | 4.096 | 8.192 | 431,2 |
| `accounting_journal_sequences` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `accounting_opening_balance_lines` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `auth_config` | 14 | 4.096 | 4.096 | 8.192 | 585,1 |
| `auth_devices` | 4 | 4.096 | 4.096 | 8.192 | 2048,0 |
| `auth_login_throttle` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `auth_policy_rules` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `auth_user_location_scopes` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `auth_user_permission_overrides` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `auth_user_roles` | 1 | 4.096 | 4.096 | 8.192 | 8192,0 |
| `backup_copy_destinations` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `backup_custody_events` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `backup_restore_drill_runs` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `backup_verifications` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `banks` | 2 | 4.096 | 4.096 | 8.192 | 4096,0 |
| `customer_credit_tier_policies` | 1 | 4.096 | 4.096 | 8.192 | 8192,0 |
| `customer_merge_members` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `document_ref_sequences` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `fraud_finding_reviews` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `fraud_policy_versions` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `fraud_scan_runs` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `installation_identity` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `inventory_document_sequences` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `payment_channels` | 4 | 4.096 | 4.096 | 8.192 | 2048,0 |
| `posting_requests` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `receivable_reminder_configs` | 1 | 4.096 | 4.096 | 8.192 | 8192,0 |
| `receivable_reminder_recipient_locations` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `restore_continuity_states` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `stock_opname_interim_movements` | 0 | 4.096 | 4.096 | 8.192 | n/a |
| `backup_scheduler_runs` | 0 | 4.096 | 0 | 4.096 | n/a |
| `backup_scheduler_state` | 1 | 4.096 | 0 | 4.096 | 4096,0 |
| `backup_staleness_events` | 0 | 4.096 | 0 | 4.096 | n/a |
| `customer_credit_global_policy` | 1 | 4.096 | 0 | 4.096 | 4096,0 |
| `fraud_finding_reviews_quarantine` | 0 | 4.096 | 0 | 4.096 | n/a |
| `fraud_policy_active` | 0 | 4.096 | 0 | 4.096 | n/a |
