# Desain kontingensi: archive-cutoff migration exact-money untuk ±2,9 juta sales

Tanggal: 2026-12  
Status: **desain kontingensi, belum keputusan GO**  
Batas lane: dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Ringkasan eksekutif

Rekomendasi kontingensi: **copy-forward archive-cutoff** — bukan convert-in-place penuh — dengan tiga artefak authoritative:

1. **Legacy archive** read-only: byte-copy database legacy sebelum cutover, dibekukan, di-hash, dan ditandatangani.
2. **Exact-money operational database** baru: berisi master lengkap, state operasional terbuka, opening baseline pada cutoff, dan evidence transaksi recent.
3. **Signed boundary manifest**: commitment hash yang mengikat archive lama, selection predicate cutoff, baseline turunan, database exact hasil copy-forward, fingerprint signing key, dan owner approval.

Cutoff waktu **provisional: 13 bulan kalender penuh terakhir** (misalnya cutover 2027-03-15 memakai boundary 2026-02-01T00:00:00Z). Angka 13 bulan bukan invariant yang diturunkan paksa dari kode; kode justru mendukung range laporan arbitrer. Ia adalah parameter operasional yang menutup bulan berjalan, 12 bulan penuh terakhir, dan bulan yang sama tahun sebelumnya. Keputusan final harus menunggu pengukuran scaling curve dan profil produksi. Yang tidak boleh dipotong murni oleh tanggal: **semua piutang open/partial, semua master, seluruh opening inventory/accounting/clearing baseline, dan dokumen lama yang masih direferensikan state terbuka.**

Alasan arsitektur ini: migration exact-money saat ini dirancang memindai dan membangun ulang evidence untuk **seluruh** `movements`, `sale_documents`, dan `payment_allocations` (`src/db/exact-money-rehearsal.ts:254`, `src/db/exact-money-rehearsal.ts:314`, `src/db/exact-money-rehearsal.ts:367`) lalu mensyaratkan count source=staging=rebuild (`src/db/exact-money-rehearsal.ts:428-447`). Pada 2,9 juta sales, full conversion berpotensi menjadi puluhan jam bila extrapolasi linear diterima; tetapi extrapolasi itu belum valid, jadi desain ini menyiapkan jalur yang tidak bergantung pada asumsi tersebut.

## 1. Evidence aktual di HEAD

### 1.1 Volume dan timing yang sudah ada

Owner mengungkap produksi nyata sekitar **2,9 juta sales / 10 tahun / 800–4.000 transaksi per hari**. Evidence repo yang ada jauh lebih kecil:

- Review consistency menyebut realistic evidence **3k sales = 11m31.963s** dan contingency strict-linear **100k = 84,075 menit**, completion sekitar T+94,075 (`docs/reviews/docs-consistency-r4-fixes-2026-12.md:8-12`). Dokumen yang sama menegaskan ini **tidak membuat production GO** (`docs/reviews/docs-consistency-r4-fixes-2026-12.md:12`).
- Rehearsal EM-10 menyatakan durasi migrasi data pada skala realistis **tidak terukur** karena migrasi tidak pernah mulai (`docs/reviews/em10-migration-rehearsal-2026-12.md:86-90`).
- Control-chain kecil saja memiliki floor ±10 menit 47 detik dari evidence slices dan drill (`docs/reviews/em10-migration-rehearsal-2026-12.md:96-111`).
- Rekomendasi review lama sengaja tidak memberi estimasi produksi karena conversion/backup/restore scale belum terukur (`docs/reviews/em10-migration-rehearsal-2026-12.md:172-186`).

Ilustrasi hazard, **bukan estimasi**: jika strict-linear 100k=84,075 menit dipakai mentah untuk 2,9 juta sales, faktor 29 menghasilkan ±2.438 menit atau ±40,6 jam hanya untuk komponen yang diekstrapolasi, belum termasuk bukti bahwa kurva benar-benar linear. Karena scaling curve belum diukur, angka ini tidak boleh dipakai sebagai window; ia hanya menunjukkan mengapa desain contingency tidak boleh menunggu.

### 1.2 Pola query operasional aktual

Kode tidak membatasi laporan ke harian/bulanan fixed window:

- Daftar report accounting mencakup journal, GL, trial balance, income statement, balance sheet, cash flow, cash position, inventory valuation, dan clearing aging; beberapa `range`, beberapa `as-of` (`src/client/screens/admin/accounting-model.ts:21-31`).
- Filter laporan menerima `from`/`to` arbitrer selama valid dan tidak terbalik (`src/client/screens/admin/accounting-model.ts:95-118`).
- Trial balance menjumlahkan journal lines dalam range filter (`src/accounting/read-models.ts:436-449`, `src/accounting/read-models.ts:573-600`).
- General ledger menghitung opening balance dari **semua baris sebelum `from`**, lalu running balance baris range (`src/accounting/read-models.ts:604-648`).
- Stock card juga menerima `from`/`to` arbitrer dan mengakumulasi saldo awal sebelum `from` (`src/read-models.ts:79-91`).

Konsekuensi honest: **tidak ada cutoff bulan yang dapat dibuktikan cukup hanya dari pola query laporan**. Setiap time cutoff harus disertai archive bridge; jika tidak, laporan arbitrary range berubah semantik.

### 1.3 Inventory moving-average butuh apa

Implementasi saat ini tidak memakai window pendek:

- Legacy average cost membaca **semua** movements item, mengakumulasi seluruh qty, costed qty, dan cost sum (`src/posting.ts:438-457`).
- Sale, transfer, dan adjustment memanggil moving average saat posting (`src/posting.ts:763-800`).
- Read model inventory valuation company-wide juga membaca movements berbiaya (`src/accounting/read-models.ts:936-955`) dan seluruh quantity/valuation per lokasi dihitung dari movements (`src/accounting/read-models.ts:962-1040`).
- Opname menghitung exact moving average sampai highwater dengan mengiterasi movement rows item sampai highwater (`src/opname/stock.ts:138-154`).

Karena itu cutoff tanggal **tidak cukup**. Migrasi harus membuat opening inventory baseline yang merepresentasikan posisi exact pada boundary. Tanpa baseline, semua history movement tetap dibutuhkan dan archive-cutoff tidak mengurangi beban correctness.

### 1.4 Piutang open items dan aging

- Open-items query default hanya mengambil `derived_status IN ('open','partial') AND outstanding_minor > 0`; tidak ada batas umur (`src/receivables/read-models.ts:49-68`).
- Row open item menyimpan document date, due date, outstanding, days overdue, source type, status, dan last payment date (`src/receivables/read-models.ts:49-75`).
- Payment service menolak invoice yang bukan open/partial atau outstanding <= 0 (`src/receivables/receivable-service.ts:236-252`).
- Clearing aging accounting membaca financial lines sampai `asOf`, membentuk debit lots, dan menghitung umur dari lot debit tertua (`src/accounting/read-models.ts:847-918`).

Konsekuensi: piutang/open financial lots adalah **state cutoff**, bukan date cutoff. Semua dokumen open/partial harus ikut walau berumur 10 tahun; dokumen paid/cancelled yang tidak lagi direferensikan boleh archive-only. Hal yang sama berlaku untuk clearing/debit lots yang masih membentuk saldo pada boundary.

### 1.5 Immutable evidence dan signing boundary

- `movements` immutable lewat trigger no-update/no-delete (`src/db/schema.ts:60-81`); `sale_documents` dan `payment_allocations` juga immutable (`src/db/schema.ts:188-215`).
- Semantic snapshot production memakai streaming per-row SHA-256 chain, bukan array besar (`docs/decisions/0025-exact-money-semantic-snapshot-streaming.md:7-19`).
- Export/archive evidence memakai streaming row digest formatVersion 1 dan artefak tidak menyimpan seluruh rows (`docs/decisions/0026-exact-money-evidence-export-streaming.md:11-20`).
- Evidence migration production wajib Ed25519 signature, trusted fingerprint eksternal, dan verification atas anchor payload, artifact hash manifest, audit payload hash, dan immutability triggers (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:8-14`).
- Fraud/audit lineage memperlakukan baris invalid sebagai quarantine, bukan menghapus evidence (`docs/decisions/0027-fraud-audit-lineage-integrity.md:24-34`).

## 2. Arsitektur yang diusulkan

```text
legacy production.db
  ├─ byte-copy + semantic snapshot + row digest + signature
  └─ menjadi legacy archive read-only  ──────────────┐
                                                     │
                                                     ▼
                                     archive exact projection/report bridge
                                                     ▲
source pre-copy at low watermark                     │
  ├─ masters/current state/open items                │
  ├─ movements/sales/payments >= T0                  │
  ├─ old rows still referenced by open state         │
  ├─ accounting/opening baselines at T0              │
  └─ final freeze delta/high-watermark closeout      │
        └─ copy-forward convert → exact operational.db
              └─ exact post-load digest + signed boundary manifest
```

### Boundary

`T0` harus dinyatakan sebagai timestamp UTC inclusive-exact, bukan “bulan lalu” informal. Semua predicate, row count, highwater IDs, dan hash harus ditulis di boundary manifest. Untuk data bisnis Asia/Jakarta, manifest juga menyimpan business-date interpretation agar laporan harian tidak ambiguous.

### Mengapa 13 bulan provisional

- Kode tidak memberi hard window, jadi angka apa pun adalah risk/operations decision.
- 13 bulan menjaga operasional bulanan normal dan perbandingan bulan yang sama tahun sebelumnya tetap berada di hot path.
- Dengan rata-rata disclosed ±795 sales/hari, 13 bulan kira-kira 313 ribu sale documents atau ±10,8% dari 2,9 juta. Pada peak 4.000/hari selama 13 bulan penuh bisa mencapai ±1,56 juta; distribusi aktual harus diukur. Karena itu pengurangan beban belum dijamin tanpa histogram bulanan produksi.
- Bila owner ternyata rutin membuka range multi-tahun, cutoff dapat diperpanjang; tetapi reporting bridge tetap wajib karena arbitrary range tidak hilang.

## 3. Apa yang migrasi penuh vs cutoff

| Klasifikasi | Data | Perlakuan |
|---|---|---|
| Migrasi penuh | `locations`, `items`, customers, banks, payment channels, chart of accounts, current credit/policy/config, active users/devices/permissions | Semua master ikut, termasuk inactive/legacy rows yang masih menjadi referensi FK/audit. Master kecil dibanding 2,9 juta sales dan menghilangkan banyak edge join. `locations`/`items` adalah master inti (`src/db/schema.ts:47-59`); banks/payment channels juga reference data (`src/db/schema.ts:152-165`). |
| Migrasi penuh state-aware | Semua receivable documents `open`/`partial`, outstanding projection, credit exposure/hold state, dan payment/allocation lineage yang diperlukan untuk reversal/audit | Tidak ada batas umur. Query operasional sendiri tidak membatasi umur open item (`src/receivables/read-models.ts:49-68`). |
| Cutoff waktu + referensi | `sale_documents`, `payment_allocations`, `movements`, cash sessions, journal entries/lines, sales returns, opname sessions, transfer evidence | Migrasikan rows `>= T0` plus rows `<T0` yang masih direferensikan oleh open receivable, open cash session, unsettled clearing lot, refundable sale policy, atau evidence chain yang masih live. Rows lain archive-only. |
| Opening baseline | Inventory quantity+valuation, account balances, clearing debit/credit lots, customer receivable opening positions | Harus dibuat sebagai derived baseline eksplisit dengan source digest. Jangan menyamar sebagai transaksi historis asli. |
| Evidence keamanan terbaru | Audit/approval/fraud lineage `>=T0` plus lineage rows yang direferensikan state migrated | Ikut selective-copy. Audit lama tetap archive-only tetapi hash-chain boundary membuatnya reachable. |
| Attachment/evidence files | Attachment yang direferensikan migrated rows/state terbuka | Copy atau re-register object references; sisanya tetap archive read-only. Jangan memutus evidence payment/attachment yang masih dipakai. |

### Inventory baseline minimal

Untuk setiap `(item_id, location_id)` pada T0 simpan:

- `qty_scaled` exact,
- costed quantity/cost sum atau unit-cost representation yang cukup untuk melanjutkan moving average,
- decomposition evidence: source movement aggregate digest dan count,
- boundary highwater movement id,
- hash baseline.

Karena read model valuation saat ini menjumlahkan seluruh movements (`src/accounting/read-models.ts:962-1040`), implementation masa depan harus memasukkan baseline sebagai input genesis. Desain tidak boleh hanya menyalin movement 13 bulan: itu mengubah qty dan moving-average cost.

### Accounting baseline minimal

Untuk setiap akun/dimensi lokasi yang dipakai GL, simpan opening debit/credit/balance pada T0. GL pasca-T0 kemudian dapat menghitung opening tanpa membaca semua journal lama; saat ini opening dibentuk dari semua financial lines sebelum `from` (`src/accounting/read-models.ts:611-614`). Untuk clearing aging, opening harus menyimpan unresolved debit lots, bukan hanya saldo net, karena umur dihitung dari lot tertua (`src/accounting/read-models.ts:867-918`).

## 4. Laporan dan export lintas boundary

Jangan melakukan SQL union mentah antara legacy REAL dan exact minor units. Desainnya adalah **federated exact reporting**:

1. **Pre-cutoff-only query** (`to < T0`): baca archive read-only atau archive projection. Output diberi provenance `archive`.
2. **Post-cutoff query** (`from >= T0`): baca exact operational DB. Output `exact`.
3. **Crossing query** (`from < T0 <= to`): dua leg dievaluasi deterministic lalu digabung pada grain report:
   - leg archive dikonversi ke exact representation memakai algorithm conversion yang sama, dalam derived archive projection;
   - leg exact dibaca normal;
   - aggregate dijumlahkan dalam minor units;
   - detail rows membawa `sourceBoundary: archive|exact` dan link evidence.

Untuk GL running balance crossing boundary, opening balance dihitung sebagai archive opening + archive movement dalam range pre-T0 + exact opening baseline; jangan double-count baseline. Untuk balance sheet/inventory valuation as-of sesudah T0, baseline T0 + movements/journals exact sudah authoritative. Untuk as-of sebelum T0, archive authoritative.

Export harus menyertakan manifest: cutoff, row count/hash per leg, conversion version, artifact hashes, dan peringatan bila archive projection belum selesai. Bila bridge belum implemented, crossing export harus **fail-closed** daripada silently truncated. Ini penting karena filter UI tidak membatasi range (`src/client/screens/admin/accounting-model.ts:95-118`).

## 5. Mekanisme cutoff: copy-forward vs convert-in-place-recent-only

### Copy-forward — direkomendasikan

Tahapan:

1. **Measure first**: histogram sales/movements/journal lines per bulan; scaling curve conversion 3k/30k/100k/300k atau subset produksi; distribusi open receivable dan clearing lots.
2. **Archive seal**: backup/copy database legacy, restore-drill copy, semantic snapshot streaming, row digest archive, signature owner key.
3. **Online pre-copy**: dari snapshot consistent pada low watermark, copy masters dan immutable rows eligible sampai highwater awal ke target exact shadow. Karena movements/sale/payment immutable (`src/db/schema.ts:60-81`, `src/db/schema.ts:188-215`), pre-copy tidak berubah di belakang.
4. **Freeze pendek**: stop writes; ambil final highwater/semantic snapshot; copy delta immutable dan mutable current state; derive baselines; validate; sign boundary manifest.
5. **Cutover**: target exact menjadi production authority; legacy file menjadi read-only archive. Rollback berarti kembali ke archive byte-copy + semua writes pasca-cutover ditangani sebagai incident/replay, bukan unsigning history.

Keunggulan: freeze jauh lebih pendek daripada full conversion, data exact hot lebih kecil, dan archive tetap evidence utuh. Biaya: butuh baseline derivation, selection-aware validation, dan reporting bridge.

### Convert-in-place-recent-only — ditolak sebagai bentuk naif

Mengubah row recent di database produksi tetapi membiarkan row lama dalam tabel yang sama mencampur dua representasi di satu authority. Itu memperumit constraint, indexing, backup, report SQL, dan audit. Bentuk ini hanya dapat diterima bila diimplementasikan sebagai expand-contract terpisah dengan schema eksplisit; pada konteks ini ia lebih buruk daripada copy-forward shadow DB.

## 6. Integritas evidence chain lintas cutoff

Boundary manifest minimal berisi:

- identity installation, schema/app versions, migration actor, owner approver, execution window;
- archive file SHA-256 + semantic snapshot checksum + row-digest checksum;
- trusted Ed25519 fingerprint sesuai boundary signing ADR (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:8-14`);
- selection predicate SQL/logic canonical dan cutoff timestamp;
- per-table selected/source/archive-only row counts;
- source row hash chain, staging hash chain, rebuild hash chain;
- opening baseline derivation input/output hashes;
- exact target post-load semantic checksum;
- rollback/restore drill artifact hash.

Chain span dilakukan dengan **hash linking**, bukan mengklaim ulang history:

```text
archive terminal evidence digest
  → referenced as predecessor evidence in exact operational genesis audit event
  → signed boundary manifest
  → first exact post-cutover audit/evidence event
```

Dengan demikian audit baru tidak perlu menyalin 10 tahun audit events untuk membuktikan asal-usulnya. Audit lama tetap dapat diverifikasi dari archive; audit baru membuktikan bahwa exact chain lahir dari archive digest tertentu. Ini konsisten dengan pendekatan streaming commitment: artifact tidak harus menyalin seluruh rows untuk menjadi tamper-evident commitment (`docs/decisions/0026-exact-money-evidence-export-streaming.md:15-20`).

Validation production harus berubah dari invariant full-table `sourceRows == stagingRows == rebuildRows` (`src/db/exact-money-rehearsal.ts:428-447`) menjadi invariant selection-aware:

1. `selectedSourceRows == stagingRows == rebuildRows` per table;
2. `selected + archived + ineligibleDuplicateOrOverlap` tidak overlap dan menjumlahkan source total;
3. baseline equations reconcile quantity/valuation/account balance;
4. referential closure: setiap FK/evidence pointer dari row migrated resolve di exact DB atau explicit archive reference;
5. recompute scoped digest pada sample dan aggregate row chain.

## 7. Alternatif honest: chunked-resumable full migration

Desain pembanding: tetap migrasikan seluruh database, tetapi pecah conversion menjadi chunk rowid/time yang resumable.

### Bentuk

- Checkpoint table berisi table name, chunk range, source hash, staging hash, rebuild hash, status, retry count.
- Worker idempotent; setiap chunk transaction kecil; dapat pause/resume.
- Final barrier tetap memvalidasi count/digest seluruh tabel.
- Dapat dikombinasikan shadow copy online agar freeze hanya delta closeout.

### Keunggulan

- Satu database exact final; tidak ada federation laporan lintas boundary.
- Evidence chain tidak split; audit dan reversal lineage tetap lokal.
- Tidak perlu opening inventory/accounting baseline sintetis.
- Resumable mengurangi risk restart dari nol.

### Biaya/risiko

- Total work tetap seluruh 2,9 juta sales plus movement/payment/journal rows; chunking tidak mengurangi pekerjaan.
- Strict-linear scaling belum tervalidasi; SQLite write amplification, index maintenance, disk cache, dan lock behavior dapat superlinear. Chunking malah dapat menambah overhead.
- Bila tetap offline/full freeze, window berpotensi puluhan jam. Bila online shadow+resume, kompleksitas delta capture mendekati copy-forward tanpa mendapatkan pengurangan data.
- Full migrated DB tetap besar; operational queries/indexes dan backup post-migration tetap menanggung 10 tahun data.

### Verdict pembanding

Chunked-resumable adalah fallback yang lebih sederhana secara semantik tetapi lebih berat secara operasional. Ia layak dipilih bila scaling curve membuktikan full conversion masuk window owner yang dapat diterima **atau** bila biaya/risk reporting bridge dinilai lebih besar daripada migration window. Ia bukan jawaban otomatis hanya karena “resumable”.

## 8. Rekomendasi dan gate keputusan

**Rekomendasi: siapkan copy-forward archive-cutoff sekarang sebagai contingency architecture.** Jangan implementasi dalam freeze lane ini. Final decision memakai gate berikut:

1. **Data distribution measurement**: sales/day/month, movements per sale, payment allocations per sale, journal lines per sale, attachment counts, audit-event growth.
2. **Open-state measurement**: umur/count piutang open-partial, unresolved clearing lots, refundable/returnable windows, open cash sessions, active opname sessions.
3. **Scaling curve**: minimal 3 ukuran dataset pada copy produksi atau harness setara; laporkan confidence, bukan strict-linear tunggal.
4. **Baseline correctness proof**: exact opening inventory/accounting/clearing reconcile terhadap archive pada T0.
5. **Bridge proof**: laporan crossing boundary reconciles terhadap full-conversion reference pada fixture multi-tahun.
6. **Evidence proof**: signed archive→genesis→post-cutover chain diverifikasi dari trusted fingerprint eksternal.
7. **Owner window decision**: cutoff bulan, accepted archive latency, dan rollback policy diputuskan tertulis.

Decision rule:

- Jika full conversion measured masuk window owner tanpa accepted-risk besar → pilih chunked-resumable/full migration karena semantik paling sederhana.
- Jika tidak → pilih copy-forward archive-cutoff dengan 13 bulan provisional atau cutoff lain yang owner setujui.
- Jika bridge/baseline correctness belum dapat dibuktikan → **no-GO** untuk archive-cutoff; jangan mengganti bukti dengan asumsi.

## 9. Pekerjaan lanjutan yang disarankan setelah freeze

1. Tambahkan measurement lane untuk histogram produksi dan scaling curve.
2. Spesifikasikan schema baseline dan archive projection secara formal, termasuk invariant reconciliation.
3. Bangun fixture 3 tahun dengan mixed legacy REAL edge cases dan uji crossing reports terhadap full-conversion oracle.
4. Spesifikasikan boundary manifest canonical JSON dan signing payload.
5. Buat drill rollback: archive restore, exact post-cutover writes replay/quarantine, dan owner witness checklist.

Dokumen ini sengaja berhenti di desain kontingensi. Ia tidak menyatakan production migration GO dan tidak mengubah implementasi.
