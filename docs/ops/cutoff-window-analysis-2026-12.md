# Analisis Cutoff Window Migrasi Produksi — 2026-12

Lane: `analyze-cutoff-window-sizing`  
Sifat: analisis read-only terhadap kode HEAD dan evidence migrasi yang sudah ada. Dokumen ini adalah input langsung untuk keputusan owner **D2 — cutoff length** pada desain copy-forward archive-cutoff. Ia bukan GO implementation, tidak mengubah runbook migration, dan tidak menghapus kebutuhan rehearsal production-scale.

## 1. Jawaban untuk keputusan owner

**Rekomendasi cutoff awal: 14 hari kalender hot transactional window, dihitung mundur dari timestamp UTC exact `T0`, plus state/reference closure penuh.**

Bentuk keputusan yang disarankan untuk ditandatangani owner:

> **D2 cutoff length:** cutoff tanggal adalah 14 hari kalender sebelum `T0` exact UTC. Semua master/current state, seluruh dokumen piutang `open`/`partial`, unresolved clearing lots, open cash sessions, active opname sessions, sale/payment/movement/journal rows yang masih direferensikan state live atau evidence chain, serta baseline inventory/accounting exact pada `T0` tetap dimigrasikan tanpa batas umur. Data lain sebelum cutoff tetap ada di archive read-only dan diakses lewat federated reporting bridge. Cutoff ini bukan penghapusan data.

**30 hari adalah ceiling negosiasi maksimum, bukan rekomendasi default.** Ia hanya boleh dipilih bila histogram produksi aktual membuktikan rolling 30-day volume jauh di bawah kapasitas rehearsal yang sudah pass. Pada envelope volume tinggi 4.000 sale/hari, 30 hari sudah menghasilkan ±120.000 sale documents dan masuk zona kegagalan deterministic EM6 yang terukur di 100k–250k sales.

**13 bulan provisional tidak layak menjadi cutoff migrasi awal dengan chain/evidence saat ini.** Pada disclosed average ±795–800 sales/hari, 13 bulan sudah sekitar 313–316 ribu sale documents — di atas titik deterministic failure 100k/250k. Pada envelope 4.000/hari, 13 bulan sekitar 1,58 juta sale documents — jauh di atas titik fatal heap OOM 500k. Karena archive federation tetap wajib untuk arbitrary/multi-year reporting, memperpanjang hot window ke 13 bulan menambah risiko migrasi besar tanpa menghilangkan bagian engineering tersulit.

Batasan penting: **bahkan 14 hari belum evidence-proven GO.** 14 hari pada 800/hari adalah ±11.200 sale documents, masih 3,7× fixture realistic 3k yang berhasil. Evidence sukses chain realistic hanya ada di 3k; failure keras terukur di 100k/250k dan fatal di 500k (`docs/reviews/migration-scaling-curve-2026-12.md:5-12`, `:126-128`). Jadi rekomendasi ini adalah **risk-minimizing cutoff untuk diproses setelah EM6 direkayasa ulang dan dibuktikan pada skala seleksi aktual**, bukan klaim bahwa 14 hari sudah dapat dimigrasikan hari ini.

## 2. Batas evidence

1. Tidak ada histogram production aktual di repo. Angka volume di sini adalah **model envelope** pada 800 dan 4.000 sale/hari, memakai rasio fixture deterministic 100k sales. Rasio fixture: 1,73895 movements/sale, 1 payment allocation/sale, 1,05153 journal entries/sale, 5,23793 journal lines/sale (`docs/reviews/migration-scaling-curve-2026-12.md:24-32`). Ini bukan pengukuran distribusi production.
2. Scaling evidence memakai sale documents sebagai satuan fixture. Companion rows menunjukkan amplifikasi nyata, tetapi tidak boleh dibaca sebagai threshold exact karena defect EM6 adalah materialisasi row-level conversion evidence dan canonical report, bukan sekadar jumlah sale documents (`docs/reviews/migration-scaling-curve-2026-12.md:34-47`).
3. Behavioral teardown Ketoko dipakai sebagai domain reference saja. Klaim implementasi di bawah selalu merujuk kode/runbook KasirSendiri HEAD.
4. Archive-cutoff design yang sudah ada menetapkan arsitektur state-aware dan boundary manifest; dokumen ini mengisi sizing/decision input, bukan mengganti desain itu (`docs/ops/archive-cutoff-migration-design-2026-12.md:92-124`).

## 3. Inventory moving-average cost: history movement tidak punya horizon alami

### 3.1 Implementasi HEAD

Moving-average cost tidak dihitung dari window tanggal atau `N` movement terakhir. Tiga jalur read semuanya membaca movement history item secara global:

- `averageCostEvidence` membaca seluruh rows `movements` untuk satu item, menjumlahkan signed quantity, costed quantity, dan cost sum; positive unvalued stock atau tidak adanya costed purchase evidence langsung error (`src/posting.ts:438-462`).
- `exactAverageCost` juga membaca seluruh costed movement rows untuk item dan menjumlahkan bigint `qty_scaled * unit_cost_minor` (`src/posting.ts:464-492`).
- Opname highwater memakai semua movement item sampai highwater ID. Quantity dapat location-scoped, tetapi cost dihitung company-wide dari seluruh movement item sampai highwater (`src/opname/stock.ts:100-154`).
- Valuasi accounting/reconciliation juga menjumlahkan costed movement rows per item dan quantity per item/location dari movement history (`src/accounting/read-models.ts:936-1040`).

Movement normal memang membawa cost:

- sale menulis qty negatif dengan `unitCost` moving-average saat posting (`src/posting.ts:750-784`);
- transfer out/in memakai cost yang sama sehingga lokasi berpindah tanpa mengubah company-wide cost (`src/posting.ts:790-820`);
- positive adjustment memerlukan unit cost input; negative adjustment memakai moving-average cost (`src/posting.ts:824-864`).

### 3.2 Apakah cost “converged” setelah N movements?

**Tidak.** Tidak ada konstanta `N`, time decay, layer expiry, atau hard reset setelah sejumlah movement. Semua costed rows ikut dalam numerator/denominator signed aggregate. Pengaruh movement lama bisa menjadi kecil secara praktis bila turnover besar, tetapi secara implementasi ia tidak pernah kedaluwarsa.

Satu-satunya reset matematis yang terbukti adalah **depletion ke nol**. Test HEAD menyatakan moving-average cost “resets after depletion and blends on repurchase”: setelah stok terjual habis, purchase baru menentukan cost baru (`tests/posting.test.ts:216-227`). Bila item fast-moving tidak pernah benar-benar habis, layer lama tetap berpengaruh tanpa batas waktu.

### 3.3 Konsekuensi untuk cutoff

Inventory **tidak membenarkan cutoff panjang**. Yang dibutuhkan adalah opening baseline exact pada `T0`, berisi minimal:

- quantity exact per `(item_id, location_id)`;
- representation costed quantity/cost sum atau unit-cost yang cukup untuk melanjutkan moving average;
- highwater movement id dan source aggregate digest;
- decomposition/reconciliation evidence terhadap archive.

Ini persis arah desain archive-cutoff existing (`docs/ops/archive-cutoff-migration-design-2026-12.md:114-124`). Menyalin hanya movement pasca-cutoff tanpa baseline akan mengubah quantity dan cost. Sebaliknya, menyalin movement bertahun-tahun hanya untuk menjaga cost adalah solusi mahal dan rapuh: cost authority seharusnya dipindahkan sebagai baseline terverifikasi, bukan direkonstruksi ulang dari seluruh history.

Karena cost juga mengatur floor harga sale, opname valuation, dan inventory valuation reconciliation, baseline yang salah adalah correctness blocker. Namun baseline yang benar membuat panjang cutoff tidak lagi menjadi syarat cost continuity.

## 4. Piutang: date cutoff saja tidak pernah aman; state cutoff wajib

### 4.1 Terms dan aging HEAD

- Default global due date adalah **10 hari** (`src/db/customer-credit-migration.ts:100-115`).
- Default customer/tier boleh menimpa sampai **3650 hari** — sepuluh tahun (`src/db/customer-credit-migration.ts:116-150`). Transaction override juga ada sebagai jalur due-date resolution (`src/customer-credit/service.ts:469-525`).
- Open-items read model menyimpan document date, due date, outstanding, days overdue, status, dan last payment date (`src/receivables/read-models.ts:49-75`).
- Query open item tidak membatasi umur dokumen; defaultnya justru memilih semua `open`/`partial` dengan outstanding positif (`src/receivables/read-models.ts:52-68`).
- Payment service menolak invoice yang bukan `open`/`partial` atau outstanding <= 0 (`src/receivables/receivable-service.ts:236-252`).

Domain reference Ketoko konsisten: piutang dapat dicicil partial per dokumen, satu pembayaran dapat menjangkau banyak invoice, jatuh tempo dilacak per faktur, dan ada aging/umur piutang (`docs/discovery/behavior/piutang-pelanggan-kredit.md:32-57`). Tetapi kesimpulan cutoff di sini berdiri dari kode HEAD di atas.

### 4.2 Apakah cutoff tanggal dapat menangkap 99%+ open items?

**Tidak dapat dibuktikan dari kode, dan tidak boleh diasumsikan.** Memang term default 10 hari berarti invoice normal yang dibayar tepat waktu akan sering berumur di bawah 14–30 hari. Namun overdue tail tidak dibatasi: schema mengizinkan term hingga 10 tahun, tidak ada write-off/expiry otomatis, dan invoice open/partial tetap collectible selama outstanding positif. Satu invoice macet berumur lima tahun tetap wajib ikut.

Karena itu target yang benar bukan “cutoff tanggal menangkap 99% open items”, melainkan:

> **100% dokumen open/partial ikut migrasi sebagai state cutoff, berapa pun umurnya; dokumen paid/cancelled yang tidak lagi direferensikan boleh archive-only.**

Desain existing sudah menyimpulkan hal yang sama (`docs/ops/archive-cutoff-migration-design-2026-12.md:58-63`). Date cutoff hanya mengurangi volume closed/paid/cancelled rows; ia bukan mekanisme completeness piutang.

Untuk keputusan operasional owner, 14 hari masih masuk akal karena default term 10 hari membuat siklus piutang normal umumnya terlihat di hot window. Tetapi semua tail overdue harus tetap ikut lewat state closure; volume tambahannya wajib diukur dari production.

## 5. Pelaporan operasional aktual: mana yang hot, mana yang federated

Runbook shift HEAD membedakan pekerjaan harian, mingguan, dan bulanan (`docs/ops/shift-operations-runbook.md:270-349`):

| Kebutuhan operator | Range aktual | Implikasi cutoff |
|---|---|---|
| Tutup shift dan keputusan selisih kas | hari berjalan / sesi yang baru tutup | Harus hot. 14 hari lebih dari cukup untuk exception shift normal, tetapi open cash session tetap state cutoff walau lebih tua. |
| Fraud review mingguan | rolling 7 hari untuk refund-frequency rules; review manual mingguan | Hot 14 hari menutup dua siklus mingguan. Evidence lama tetap archive; lineage yang masih live ikut state/reference closure. |
| Klaim refund non-tunai | mingguan atau lebih sering bila ada retur | Klaim terbuka harus state cutoff. Tidak ada batas umur eksplisit pada lookup returnable sale; sale lama yang masih eligible/terevidence tidak boleh hilang hanya karena tanggal (`src/sales-returns/returnable.ts:116-150`). |
| Export accounting bulanan | periode/filter arbitrary; neraca saldo dan laba rugi punya export server authoritative | Melintasi cutoff pada sebagian besar bulan. Wajib federated bridge. Ini tidak dapat dihindari bahkan dengan cutoff 13 bulan untuk range multi-tahun. |
| Piutang aging/open items export | as-of/current aging, arbitrary filter lokasi | Open state harus lengkap tanpa batas umur; history payment lama bisa archive bila tidak dibutuhkan lineage live. |
| Kartu stok | arbitrary `from`/`to`; opening balance dihitung dari movement sebelum `from` (`src/read-models.ts:79-115`) | Range lintas cutoff harus federated. Baseline movement di `T0` dibutuhkan agar opening pasca-cutoff benar. |
| Laporan tahunan/pajak/audit | multi-year arbitrary | Selalu federated/archive; bukan alasan memperbesar hot migration window. |

Accounting UI memang menyediakan laporan range/as-of arbitrary: journal, GL, trial balance, income statement, balance sheet, cash flow, cash position, inventory valuation, dan clearing aging (`src/client/screens/admin/accounting-model.ts:1-31`). Artinya tidak ada panjang cutoff finite yang membuat semua laporan tetap purely hot. Federation adalah requirement arsitektur, bukan fitur tambahan opsional.

Ada juga alasan performa untuk tidak mempertahankan 10 tahun data di operational DB. Analisis awal pada fixture 100k sales menemukan trial balance p50 10,06 detik dan income statement 5,82 detik saat reports membaca 523.793 journal lines (`docs/reviews/performance-index-analysis-2026-12.md:7-17`). HEAD kemudian sudah memperbaiki sebagian besar bottleneck itu menjadi sekitar 1,36 detik dan 0,595 detik, tetapi revalidation tetap menyatakan sisa biaya inheren untuk agregasi full-period 523k lines dan piutang masih mematerialisasi agregat allocations (`docs/reviews/scale-revalidation-2026-12.md:7-24`, `:82-115`). Cutoff pendek menurunkan working set operational, tetapi tetap bukan pengganti report/projection architecture yang benar.

## 6. Opname: history lintas cutoff tidak dibutuhkan untuk correctness sesi baru

HEAD opname adalah workflow berlapis yang lebih kuat daripada domain legacy:

- hanya satu active session per location pada status `draft/counting/in_review/approved` (`src/opname/session-service.ts:198-235`);
- session menyimpan `initial_movement_highwater_id`;
- setiap count observation menyimpan counted qty, book qty pada highwater, valuation unit cost/state, actor, dan payload hash (`src/opname/session-service.ts:320-381`);
- posting memerlukan seluruh line accepted, reason code untuk nonzero variance, review payload hash cocok, dan approval one-time (`src/opname/posting-service.ts:59-98`);
- posting variance menulis adjustment movement dan audit evidence (`src/opname/posting-service.ts:144-255`).

Konsekuensi cutoff:

1. **Active opname sessions wajib ikut tanpa batas umur.** Sesi yang masih draft/counting/in_review/approved adalah state live; highwater dan observation evidence-nya harus konsisten.
2. **Posted opname lama tidak dibutuhkan untuk menghitung variance sesi baru.** Sesi baru mengambil highwater movement terbaru, lalu menghitung book quantity/cost dari movement/baseline sampai highwater itu. Selama inventory baseline exact benar, opname masa depan tidak memerlukan movement/opname lintas-cutoff.
3. **Analisis shrinkage/variance lintas waktu tetap kebutuhan reporting/audit, tetapi dapat federated.** Tidak ditemukan read model HEAD yang menjadikan historical cross-session variance sebagai input correctness posting baru. Karena siklus operasional lazim bulanan, 14 hari tidak menjamin satu sesi bulanan lengkap selalu hot; ini acceptable karena archive bridge memang wajib.
4. Jika owner ingin melihat trend shrinkage bulanan/tahunan, itu masuk federated reporting, bukan alasan memperbesar hot window.

## 7. Estimasi volume rows per cutoff length

### 7.1 Rasio yang dipakai

Rasio fixture deterministic 100k:

| stream | rows per sale document |
|---|---:|
| movements total | 1,73895 |
| payment allocations | 1,00000 |
| journal entries | 1,05153 |
| journal lines | 5,23793 |
| **core fact rows** | **±10,02841** |

Tambahan planning production-like yang tidak selalu masuk EM6/core selection: fraud sale line evidence ±1,41745/sale, posting requests ±2,41745 rows/sale, audit events central planning ±1,5/sale, receivable documents ±0,08333/sale. Rasio ini fixture/model kapasitas, bukan distribusi production (`docs/reviews/data-retention-growth-2026-12.md:103-172`).

### 7.2 Envelope 800–4.000 sale/hari

Semua angka dibulatkan. “Core rows” = sale documents + movements + payment allocations + journal entries + journal lines. Ini belum termasuk audit, posting requests, fraud evidence, attachment metadata, receivable/open-state rows, master rows, atau rows lama yang ikut karena reference closure.

| cutoff | sale docs 800 / 4.000 per hari | movements | journal lines | core rows | zona evidence |
|---|---:|---:|---:|---:|---|
| **14 hari** | 11,2k / 56k | 19,5k / 97,4k | 58,7k / 293,3k | 112k / 562k | Keduanya di bawah skala failure 100k sales, tetapi masih di atas success proof 3k. |
| **30 hari** | 24k / 120k | 41,7k / 208,7k | 125,7k / 628,6k | 241k / 1,203m | Low unproven; high masuk zona deterministic failure 100k–250k. |
| **62 hari** | 49,6k / 248k | 86,3k / 431,3k | 259,8k / 1,299m | 497k / 2,487m | Low unproven; high praktis di titik deterministic failure 250k. |
| **90 hari** | 72k / 360k | 125,2k / 626k | 377,1k / 1,886m | 722k / 3,610m | Low unproven; high jauh di atas failure 250k dan mendekati fatal zone 500k. |
| **180 hari** | 144k / 720k | 250,4k / 1,252m | 754,3k / 3,771m | 1,444m / 7,220m | Low sudah deterministic-fail scale; high di atas fatal OOM scale. |
| **13 bulan ±395 hari** | 316k / 1,58m | 549,5k / 2,748m | 1,655m / 8,276m | 3,169m / 15,845m | Low deterministic-fail scale; high sangat fatal. Tidak layak sebagai cutoff awal. |
| **24 bulan ±730 hari** | 584k / 2,92m | 1,016m / 5,078m | 3,059m / 15,295m | 5,857m / 29,283m | Low sudah di atas fatal 500k; high mendekati seluruh production 2,9m. |

Interpretasi evidence zones:

- **3k:** satu-satunya realistic rehearsal success chain, total sekitar 11,53 menit tetapi 10 menit di antaranya quiet floor (`docs/reviews/migration-scaling-curve-2026-12.md:126-128`).
- **100k/250k:** EM6 deterministic `RangeError: Invalid string length`; bukan completion (`docs/reviews/migration-scaling-curve-2026-12.md:5-12`).
- **500k:** EM6 fatal heap OOM / exit 134.
- **2,9m:** tidak ada completion finite dengan chain monolitik; lower-bound evidence-only saja ±81–84 menit melawan budget efektif 58 menit (`docs/reviews/migration-scaling-curve-2026-12.md:5-12`).

Dari tabel ini terlihat titik kritisnya bukan “13 bulan vs 12 bulan”, melainkan apakah selection berada jauh di bawah failure scale yang sudah terbukti. Pada sustained high envelope, hanya 14 hari yang tetap di bawah 100k sale documents. Itulah alasan utama rekomendasi 14 hari.

## 8. Mengapa bukan 30/62/90 hari atau 13 bulan

1. **30 hari** menarik secara operasional karena menyerupai satu bulan, tetapi rolling calendar month tidak dijamin penuh dan high envelope sudah 120k sale documents. Ia boleh menjadi ceiling hanya setelah histogram production membuktikan volume aktual rendah dan EM6 baru pass rehearsal pada seleksi itu.
2. **62 hari** adalah minimum kasar untuk menjamin current month + previous calendar month hot. Namun high envelope ±248k sale documents praktis menyentuh titik failure 250k; low envelope 49,6k pun belum punya success evidence. Memilih 62 hari berarti membayar risiko besar hanya untuk menghindari federation pada laporan bulanan — padahal federation tetap wajib.
3. **90 hari** tidak memberi properti bisnis unik yang cukup kuat. Quarterly reporting tetap sering lintas batas kalender, dan high/low volume semakin dalam zona failure.
4. **180 hari/13 bulan/24 bulan** adalah arah yang salah untuk migration risk reduction. Mereka mengubah copy-forward menjadi semi-full migration: volume besar, runtime panjang, evidence besar, rollback lebih berat, tetapi tetap tidak menghilangkan archive bridge untuk umur data 10 tahun.

## 9. Measurement wajib sebelum D2 dianggap executable

D2 dapat dipilih sekarang sebagai arah sizing, tetapi archive-cutoff belum boleh GO sebelum measurement berikut ada sebagai artefak signed/witnessed:

1. **Histogram production aktual**: sale documents per business date, lalu rolling sums untuk 7/14/30/62/90/395 hari. Ukur juga movements, payment allocations, journal entries/lines, cash sessions, audit events, posting requests, attachments, dan bytes per rolling window.
2. **Open-state measurement** seperti yang sudah diminta desain existing: umur/count piutang open-partial, unresolved clearing lots, refundable/returnable sale references, open cash sessions, active opname sessions (`docs/ops/archive-cutoff-migration-design-2026-12.md:226-241`).
3. **Reference-closure inflation**: berapa rows tambahan `<T0` yang harus ikut karena open piutang, returnable evidence, clearing, cash/opname state, fraud/audit lineage, dan attachment references. Ini dapat mengubah effective volume walaupun date cutoff 14 hari kecil.
4. **Inventory movement histogram per item**: movement count per item, umur movement cost-affecting tertua, apakah item pernah depleted ke nol, dan distribusi costed quantity/cost sum pada `T0`. Tujuannya bukan memilih cutoff lebih panjang, melainkan membuktikan baseline derivation.
5. **Rehearsal pasca-perbaikan EM6** pada minimal volume seleksi aktual × safety factor. Karena 14 hari normal ±11,2k sales sudah di atas proof 3k, tidak boleh ada klaim pass sebelum measured rehearsal pada dataset seleksi yang representatif.
6. **Bridge correctness proof** untuk laporan harian/bulanan/tahunan yang melintasi boundary, dibanding oracle full-conversion pada fixture multi-tahun.

## 10. Risiko yang tetap ada setelah memilih 14 hari

- **False comfort:** 14 hari bukan magic safe number. Tanpa streaming/chunked EM6 dan evidence redesign, chain tetap dapat gagal.
- **Reference closure tail:** piutang lama, return lineage, unresolved clearing, atau audit lineage dapat menarik rows tua dan memperbesar selection.
- **Baseline correctness:** inventory/accounting/clearing baseline salah berarti cost floor, valuation, opname variance, dan laporan keuangan salah meskipun row counts kecil.
- **Operational trust:** owner/kasir harus memahami archive read-only vs operational hot DB. Federation harus menyembunyikan kompleksitas itu dengan provenance jelas; jangan memaksa operator memilih database manual.
- **Reporting performance:** cutoff membantu working set, tetapi tidak menyelesaikan read-model unbounded yang sudah terukur pada 100k fixture.

## 11. Rekomendasi akhir

1. **Pilih 14 hari kalender sebagai cutoff length awal** untuk desain copy-forward, dengan state/reference closure penuh.
2. **Catat 30 hari sebagai ceiling alternatif maksimum** hanya bila measurement production membuktikan rolling volume aktual dan rehearsal pasca-EM6 mendukungnya.
3. **Tolak 13 bulan sebagai cutoff migrasi awal.** Simpan 13 bulan hanya sebagai requirement reporting federated/perbandingan tahunan, bukan sebagai volume yang harus dikonversi ke hot operational DB.
4. **Jangan GO implementation** sebelum EM6/evidence chain direkayasa ulang dan semua measurement gate pada desain archive-cutoff terpenuhi.
5. **Perlakukan cutoff sebagai risk reduction, bukan data retention policy.** Archive tetap authoritative read-only untuk data lama; operational exact DB adalah kelanjutan state yang dibuktikan dari archive digest.

Keputusan ini meminimalkan volume konversi tanpa mengorbankan correctness domain: inventory dilanjutkan lewat baseline exact, piutang/open financial state ikut tanpa batas umur, opname masa depan tidak memerlukan history lama, dan laporan operasional/tahunan dilayani archive-federated yang memang wajib ada.
