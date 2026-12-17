# Program Pre-Migration R2 — exact-money production migration pada skala nyata

Tanggal: 2026-12-17
Status: **master program aktif; menggantikan asumsi window monolitik lama**
Baseline dokumen: HEAD lane ini dibuat dari `origin/main` pada commit `dd5224338f7416b63f4f00fee223da366b70af14`
Sifat dokumen: program/gate planning. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Ringkasan untuk owner dalam bahasa sederhana

Kita **belum boleh pindah ke sistem baru**.

Alat pindah data yang sekarang sudah terbukti rusak sebelum datanya sebanyak data toko asli. Pada latihan 100 ribu dan 250 ribu penjualan, alat itu berhenti karena laporannya terlalu besar. Pada 500 ribu penjualan, komputer kehabisan memori dan prosesnya mati. Toko asli punya sekitar **2,9 juta penjualan**, jauh lebih besar dari semua latihan itu.

Bahkan pekerjaan pembuktiannya saja diperkirakan butuh **81–84 menit**, sedangkan waktu aman yang tersedia hanya **58 menit**. Itu belum termasuk pekerjaan migrasi utama, backup akhir, pemeriksaan, dan keputusan manusia. Jadi rencana lama tidak masuk akal.

Ada juga bug biaya barang. Setelah beberapa penjualan, sistem bisa mengunci dirinya sendiri dan menolak penjualan berikutnya. Toko memproses sekitar **800–4.000 transaksi setiap hari**, jadi bug ini tidak bisa dibiarkan.

Rencana barunya:

1. perbaiki dulu bug biaya barang;
2. ubah alat migrasi supaya membaca data sedikit demi sedikit, bukan sekaligus;
3. kunci data lama sebagai arsip yang tidak bisa diubah, lalu pindahkan data yang masih dipakai ke sistem baru;
4. latihan memakai salinan data toko asli;
5. setelah latihan itu lulus, owner baru memutuskan boleh pindah atau belum.

**Tidak ada tanggal migrasi produksi sebelum latihan dengan salinan data asli lulus.**

## 1. Keputusan program R2

Program lama menganggap chain exact-money EM6–EM10 dapat dijalankan sebagai satu window monolitik. Anggapan itu sekarang **invalid secara evidence**.

Keputusan R2:

1. **EM6 streaming/chunked redesign adalah blocker P0.** Current implementation tidak memiliki completion finite pada skala production.
2. **Lane 11 scale-cost evidence fix adalah blocker pre-migration.** Ia bukan backlog pasca-migrasi bernomor 11 yang menunggu migration selesai.
3. **Archive-cutoff copy-forward naik dari desain kontingensi menjadi workstream implementasi pre-migration.** Dengan evidence scaling terbaru, full monolithic conversion bukan path default yang dapat dipertahankan.
4. **Rehearsal-at-scale memakai copy data produksi nyata adalah gate final.** Fixture synthetic tetap berguna untuk debugging, tetapi tidak cukup untuk GO.
5. **Semua lane post-migration 01–17 dan extraction lanes tetap sesudah migration.** Program ini mengubah gate sebelum migration, bukan memberi izin memulai lane pasca-migrasi lebih awal.
6. **Tidak ada production migration GO sebelum seluruh gate di dokumen ini hijau dan owner menandatangani keputusan tertulis.**

## 2. Evidence yang menggantikan asumsi lama

### 2.1 Skala produksi yang sebenarnya

Produksi owner bukan dataset kecil:

- sekitar **2,9 juta sales**;
- sekitar **10 tahun operasi digital**;
- sekitar **800–4.000 transaksi per hari**.

Angka ini mengubah arti semua rehearsal lama. Evidence realistic 3k sales hanya membuktikan control chain dapat berjalan pada dataset kecil; ia tidak membuktikan feasibility produksi.

### 2.2 EM6 gagal sebelum skala produksi

Evidence di `docs/reviews/migration-scaling-curve-2026-12.md`:

| Skala fixture | Hasil current EM6 | Arti |
|---:|---|---|
| 100k sales | deterministic `RangeError: Invalid string length` | canonical report monolitik melampaui batas string V8 |
| 250k sales | deterministic `RangeError: Invalid string length` | failure berulang, bukan noise |
| 500k sales | fatal heap OOM / exit 134 | object graph dan GC menghabiskan heap sebelum error normal tercatat |
| 2,9M sales production | tidak pernah diuji sampai selesai karena failure sudah terjadi jauh lebih kecil | **tidak ada completion finite yang dapat dijadwalkan** |

Root cause teknis: EM6 membangun seluruh row-level conversion evidence sebagai object graph, menduplikasinya dalam report, lalu membuat satu canonical JSON string raksasa sebelum hashing. Menambah heap tidak menyelesaikan batas panjang string dan tidak mengubah arsitektur monolitik.

### 2.3 Arithmetic window sudah tidak masuk

Window efektif chain lama adalah T+10 sampai T+68: **58 menit**.

Lower-bound evidence-only pada 2,9M sales:

- strict linear: **81,37 menit**;
- linear intercept: **80,65 menit**;
- power-law: **84,00 menit**.

Angka itu hanya untuk lima slice evidence plus quiet floor sepuluh menit. Ia belum memasukkan EM6–EM10 migration itu sendiri, drill EM9/EM10, backup/integrity, final protected backup, gate manusia, atau troubleshooting. Menambahkan EM6 *time-to-failure* saja membawa lower-bound sekitar **109–111 menit**, dan itu tetap bukan completion karena EM6 memang gagal.

Konsekuensi: semua rencana yang masih memakai window 90 menit monolitik, sensitivity 3k→100k, atau extrapolasi r2 lama harus diperlakukan sebagai **superseded** untuk skala produksi nyata.

### 2.4 Lane 11 adalah blocker operasional nyata

Evidence `docs/reviews/scale-capacity-2026-12.md` membuktikan write exact cash sale dapat **self-poison**: row movement dengan legacy floating cost tidak memiliki exact cost evidence, lalu sale berikutnya fail-closed dengan `exact inventory cost evidence unavailable`.

Dengan 800–4.000 write/transaksi per hari, production tidak dapat menunggu bug ini menjadi pekerjaan setelah migration. Runtime prevention, owner-correction artifact, dan integrasi EM6/EM7 harus selesai sebelum evidence migration produksi di-seal.

### 2.5 Archive-cutoff sudah punya desain, tetapi belum implementation

`docs/ops/archive-cutoff-migration-design-2026-12.md` merekomendasikan copy-forward archive-cutoff dengan tiga artefak authoritative:

1. legacy archive read-only yang disegel;
2. exact-money operational database baru;
3. signed boundary manifest.

Desain itu ditulis sebagai kontingensi karena scaling curve belum ada. Sekarang scaling curve sudah ada dan membuktikan monolithic chain tidak feasible. Karena itu statusnya berubah: **archive-cutoff menjadi path default yang harus diimplementasikan dan dibuktikan**, sedangkan full/chunked migration hanya fallback bila rehearsal nyata membuktikan window owner dapat menampungnya.

Penting: archive-cutoff **tidak menghapus kebutuhan EM6 streaming**. Cutoff provisional awal adalah 14 hari; 13 bulan deprecated karena dapat berisi sekitar 313 ribu sales pada rata-rata disclosed dan jauh lebih besar pada periode peak. Streaming redesign tetap P0 meskipun hot dataset diperkecil.

## 3. Tujuan, non-tujuan, dan prinsip program

### 3.1 Tujuan

Program ini selesai ketika owner memiliki satu keputusan production migration yang evidence-backed:

- migration path jelas: copy-forward archive-cutoff atau fallback full/chunked yang terbukti;
- runtime tidak lagi menimbulkan cost-evidence self-poisoning;
- EM6 dapat selesai dengan memory bounded dan resume aman pada skala besar;
- archive, baseline, boundary manifest, reporting bridge, dan rollback terbukti;
- rehearsal copy produksi nyata lulus end-to-end;
- runbook produksi diregenerasi sesuai implementation final;
- owner dapat memilih GO/NO-GO dengan risiko yang diketahui.

### 3.2 Non-tujuan

- Tidak mengubah implementation di lane planning ini.
- Tidak menetapkan tanggal kalender migration.
- Tidak mengeksekusi lane 01–17.
- Tidak menganggap fixture synthetic sebagai pengganti copy produksi.
- Tidak membuka freeze implementation secara umum.

### 3.3 Prinsip yang tidak boleh dilanggar

1. Tidak ada silent rewrite immutable ledger.
2. Tidak ada direct `UPDATE movements` untuk repair biaya.
3. Tidak ada silent truncation laporan lintas arsip.
4. Tidak ada artifact/repair tanpa owner approval dan hash provenance.
5. Tidak ada production migration tanpa backup/restore/boundary drill.
6. Tidak ada push/merge tanpa instruksi owner.
7. Implementation tetap serial sesuai `AGENTS.md`; paralelisasi hanya untuk pekerjaan yang benar-benar read-only/design atau bila owner secara eksplisit mengizinkan integrator-managed parallelism.

## 4. Workstream pre-migration

### WS-00 — Governance, owner decisions, dan akses copy produksi

**Tujuan:** membuka keputusan yang selama ini menjadi critical path dan memastikan rehearsal data asli dapat dilakukan tanpa mengorbankan privacy/security.

Scope:

- owner menyetujui scope lane 11 dan financial correction semantics;
- owner memutuskan siapa yang boleh mengakses copy produksi, di mana copy disimpan, bagaimana copy dienkripsi/dihapus, dan siapa witness rehearsal;
- owner menetapkan interpretasi tanggal bisnis Asia/Jakarta untuk cutoff;
- owner menetapkan parameter awal maintenance window dan downtime yang masih dapat diterima;
- owner memutuskan apakah fallback full migration masih ingin dipertahankan bila archive-cutoff sudah lulus.

Exit gate:

- decision log tertulis;
- copy-handling procedure tertulis;
- tidak ada akses copy produksi sebelum owner approval.

Estimasi effort: **1–2 engineer-days** plus waktu keputusan owner.
Parallelization: dapat berjalan sejak sekarang dan paralel dengan semua analisis read-only.

### WS-01 — Lane 11 scale-cost evidence fix sebagai PRE-MIGRATION BLOCKER

**Tujuan:** menghentikan self-poisoning write path dan menyediakan repair evidence yang sah untuk row dirty historis.

Sumber utama: `lane-prompts/post-migration/11-scale-cost-evidence-fix.md`, `docs/reviews/scale-capacity-2026-12.md`, dan `docs/ops/production-readiness-final-report-2026-12.md`.

Scope minimal yang harus selesai:

1. exact inventory cost prevention pada write path purchase/sale/adjust/transfer/reversal;
2. invariant no-silent-null untuk costed movements yang memang harus exact;
3. klasifikasi error internal dirty-state agar tidak tampil sebagai validation 400 kesalahan cashier;
4. scan/plan/verify/seal owner-correction artifact untuk movement cost;
5. deterministic moving-average replay dengan proof per row;
6. klasifikasi row: automatic derived repair, migration-convertible, manual owner required, atau blocked by manual input cost;
7. integrasi `owner_corrected` ke EM6 scan/staging dan preservasi sampai EM7/EM9/EM10;
8. regression tests lengkap yang diminta lane 11;
9. rehearsal ulang karena conversion semantics dan artifact manifest berubah.

Exit gate:

- sale exact berulang tidak self-poison;
- row dirty tanpa artifact tetap fail-closed;
- row dirty dengan artifact valid menjadi `owner_corrected` dengan provenance hash;
- corrected units survive EM7 rebuild;
- readiness cost completeness diperiksa sebelum EM9/EM10;
- `npm run verify` hijau;
- rehearsal chain baru memiliki evidence artifact yang dapat ditinjau owner.

Estimasi effort: **8–13 engineer-days**, belum termasuk review owner atau perbaikan temuan rehearsal.
Dependency: tidak bergantung pada EM6 streaming redesign, tetapi harus mendahului redesign final integration bila keduanya menyentuh scan/staging EM6.
Parallelization: desain artifact, test matrix, dan owner decision dapat paralel; implementation tidak boleh paralel dengan EM6 streaming karena overlap conversion semantics.

Mengapa P0: write volume produksi 800–4.000/hari membuat risiko dirty-state terus bertambah. Migration yang dimulai tanpa fix ini dapat mengunci data produksi atau memproduksi evidence yang harus diulang.

### WS-02 — EM6 streaming/chunked redesign sebagai P0 scale blocker

**Tujuan:** membuat EM6 benar-benar dapat selesai pada skala besar dengan memory bounded, report digest sah, dan resume setelah crash.

Sumber evidence: `docs/reviews/migration-scaling-curve-2026-12.md`.

Scope minimal:

1. hapus kebutuhan materializing seluruh `rows`, `WorkRow[]`, `outputs[]`, dan canonical string monolitik;
2. scan conversion per batch/keyset dengan urutan deterministic yang sama;
3. workspace migration-only resumable berbasis SQLite sidecar, bukan runtime overlay;
4. checkpoint batch atomic; crash di tengah batch mengulang batch itu, bukan seluruh scan;
5. staging generation chunked dengan lookup/join workspace;
6. canonical streaming writer untuk digest report;
7. archive row evidence eksternal dengan manifest hash kecil;
8. final migration transaction tetap atomic, termasuk artifact consumption;
9. validasi compatibility digest byte-exact v1, atau owner-approved algorithm versioning bila byte-exact terbukti tidak mungkin;
10. integrasi metadata EM7/EM10 tanpa merusak hash chain.

Exit gate teknis minimum:

- fixture kecil menghasilkan checksum yang sama dengan golden implementation lama untuk logical payload sama;
- max memory tidak tumbuh linear dengan row count pada scan/digest;
- 100k, 250k, 500k, dan 1M fixture berhasil complete tanpa `RangeError`/OOM;
- kill/resume test membuktikan tidak mengulang seluruh scan dari nol;
- artifact consumption rollback ikut rollback bila final migration transaction rollback;
- EM7 tetap memvalidasi EM6 report hash/metadata secara eksplisit;
- `npm run verify` hijau.

Estimasi effort: **10–15 engineer-days implementation** plus **2–4 engineer-days measurement/scale validation**, belum termasuk perbaikan defect yang ditemukan pada run besar. Confidence estimasi medium-low karena arsitektur digest/report berubah dalam.
Dependency: ideal setelah WS-01 agar semantics `owner_corrected` tidak memaksa redesign ulang. Beberapa desain workspace/canonical-writer proof-of-concept dapat disiapkan paralel sebagai read-only/spike, tetapi implementation serial setelah WS-01.
Parallelization: harness measurement dan test-vector preparation dapat paralel; implementation EM6 tidak paralel dengan WS-01 atau archive integration.

Mengapa P0: current chain tidak punya completion finite. Tanpa workstream ini, semua pilihan migration — full, archive-cutoff, atau chunked-resumable — tetap mustahil.

### WS-03 — Implementasi archive-cutoff copy-forward

**Tujuan:** mengubah desain kontingensi menjadi migration path implementable dan terukur.

Sumber utama: `docs/ops/archive-cutoff-migration-design-2026-12.md`.

Subworkstream:

#### WS-03a — Profiling distribusi data produksi

Ukur pada copy produksi:

- histogram sales, movements, payment allocations, journal lines, attachments, audit events per bulan;
- distribusi open/partial receivables berdasarkan umur;
- unresolved clearing lots;
- refundable/returnable windows;
- open cash/opname sessions;
- data volume per 14 hari provisional, ceiling alternatif 30 hari, dan amendment cutoff lain bila owner memintanya.

Exit gate: owner dapat memilih cutoff dari data, bukan tebakan.

Estimasi: **2–3 engineer-days** setelah copy tersedia.

#### WS-03b — Boundary manifest dan archive seal

Implementasikan/spec-finalkan:

- canonical cutoff timestamp UTC dan business-date interpretation;
- selection predicate canonical;
- per-table selected/source/archive-only row counts;
- archive file SHA-256, semantic snapshot checksum, row-digest checksum;
- trusted signing fingerprint;
- baseline input/output hashes;
- exact target post-load checksum;
- signed archive→genesis→post-cutover chain.

Exit gate: manifest dapat diverifikasi independent dari trusted fingerprint eksternal; restore drill archive pass.

Estimasi: **3–5 engineer-days**.

#### WS-03c — Opening baselines

Implementasikan derived baseline eksplisit untuk:

- inventory quantity dan valuation per `(item_id, location_id)` pada T0;
- moving-average state yang cukup untuk melanjutkan costing;
- account balances/opening GL positions;
- unresolved clearing lots, bukan hanya saldo net;
- customer receivable opening positions dan lineage state terbuka.

Exit gate: baseline reconcile terhadap archive pada T0; invariant selection-aware menggantikan invariant full-table lama.

Estimasi: **5–8 engineer-days**.

#### WS-03d — Copy-forward execution engine

Implementasikan:

- online pre-copy masters/current state/open items/rows `>=T0`/rows lama yang masih direferensikan;
- highwater/low-watermark tracking;
- short freeze delta closeout;
- immutable delta copy;
- selection-aware validation `selectedSourceRows == stagingRows == rebuildRows`;
- referential closure ke exact DB atau explicit archive reference;
- evidence schedule yang dipisah antara pre-window online validation dan short-freeze closeout; jangan memaksa struktur T+10→T+68 monolitik lama, tetapi quiet floor/evidence slice yang masih diperlukan harus ditempatkan eksplisit dan diukur;
- rollback/quarantine procedure untuk writes pasca-cutover.

Exit gate: copy-forward dapat diulang pada fixture multi-tahun dan copy produksi dengan mismatch zero atau semua mismatch fail-closed terjelaskan.

Estimasi: **5–8 engineer-days**.

#### WS-03e — Federated exact reporting bridge

Implementasikan atau buktikan fail-closed sesuai desain:

- pre-cutoff query membaca archive/projection;
- post-cutoff query membaca exact operational DB;
- crossing query dua-leg deterministic dengan minor-unit aggregation;
- `sourceBoundary` provenance pada detail rows;
- export manifest per leg;
- tidak ada SQL union mentah legacy REAL dengan exact minor units.

Exit gate: crossing reports reconcile terhadap full-conversion oracle pada fixture multi-tahun. Bila bridge belum selesai, crossing export harus fail-closed; itu berarti production GO belum boleh terjadi kecuali owner secara tertulis menerima laporan lintas-boundary tidak tersedia — default program adalah **tidak menerima** risiko itu.

Estimasi: **6–10 engineer-days**.

Total WS-03: **21–34 engineer-days** plus waktu akses data, review owner, dan defect-fix cycles. Confidence low karena ini implementation baru, bukan dokumentasi lagi.
Dependency: desain dapat mulai sekarang; implementation integration harus menunggu semantics WS-01 dan engine WS-02 cukup stabil.
Parallelization: profiling, fixture/oracle construction, manifest schema, dan reporting-bridge design dapat paralel sebagai track read-only/design. Implementation file yang menyentuh migration engine harus serial.

### WS-04 — Rehearsal-at-scale memakai copy data produksi nyata

**Tujuan:** membuktikan seluruh path pada data dengan distribusi, edge cases, volume, dan durasi nyata sebelum owner memutuskan GO.

Fixture synthetic tetap dipakai untuk unit/regression, tetapi final gate harus memakai copy produksi nyata karena:

- distribusi bulanan aktual menentukan ukuran hot dataset;
- edge cases legacy cost/split/payment/attachment hanya terlihat pada data asli;
- disk/backup/restore size aktual tidak dapat digantikan oleh fixture ideal;
- owner harus tahu freeze window nyata, bukan lower-bound teoritis.

Scope rehearsal:

1. copy produksi dibuat dan dilindungi sesuai WS-00;
2. profiling WS-03a dijalankan;
3. scan/plan owner-correction artifact pada copy;
4. archive seal + restore drill;
5. online pre-copy dan delta closeout simulation;
6. EM6 streaming + EM7–EM10 chain atau selection-aware equivalent pada copy;
7. opening baseline reconciliation;
8. crossing report oracle comparison pada sampel yang sudah ditetapkan;
9. backup protected final dan restore drill;
10. smoke POS/accounting/inventory/piutang;
11. rollback drill dan incident checklist;
12. measurement memory, wall-clock per fase, disk usage, I/O, resume behavior.

Exit gate minimum:

- zero unexplained rejected rows;
- semua owner/manual-required rows memiliki disposition tertulis;
- checksum/count/manifest verification pass;
- crossing report reconciliation pass;
- archive and protected backup restore pass;
- freeze/closeout duration measured dan berada dalam budget owner dengan margin yang owner tetapkan;
- memory bounded terbukti pada copy production;
- evidence packet lengkap tersimpan di `ops/` atau lokasi artifact owner-approved;
- owner sign-off GO/NO-GO terpisah setelah membaca evidence.

Estimasi effort: **5–8 engineer-days preparation/analysis** plus wall-clock rehearsal dan setidaknya satu repeat rehearsal bila implementation berubah material. Estimasi tidak mencakup defect fixing.
Dependency: WS-01, WS-02, dan WS-03 implementation candidate harus lengkap; copy-handling WS-00 harus disetujui.
Parallelization: tidak paralel dengan implementation lane aktif pada codebase yang sama karena harus menguji frozen candidate. Beberapa metric dashboard/checklist dapat disiapkan paralel.

### WS-05 — Regenerasi runbook, owner packet, dan migration execution plan

**Tujuan:** mengganti runbook/window lama agar operator tidak menjalankan rencana monolitik yang sudah invalid.

Scope:

- amend `docs/ops/exact-money-production-migration-runbook.md` setelah implementation final;
- regenerasi `docs/ops/migration-window-minute-by-minute.md` dari measured copy-production rehearsal, bukan extrapolasi lama;
- update owner decision packet dengan cutoff, archive access, rollback policy, accepted risk, dan final go/no-go form;
- dokumentasikan prosedur quarantine writes bila rollback setelah cutover;
- dokumentasikan data-copy cleanup/destruction evidence;
- menyatakan eksplisit bagian mana dari rencana 90 menit lama yang superseded.

Exit gate: operator dry-run dapat mengikuti runbook baru tanpa interpretasi bebas; semua command dan artifact binding cocok dengan implementation final.

Estimasi effort: **2–4 engineer-days**, sebagian besar setelah rehearsal-at-scale.
Dependency: final command surface WS-01–WS-04.
Parallelization: template/checklist dapat disiapkan awal; angka final tidak boleh diisi sebelum rehearsal.

## 5. Dependency graph program

```mermaid
flowchart TD
  GOV[WS-00 owner decisions + copy access] --> PROF[WS-03a production profiling]
  GOV --> L11[WS-01 lane 11 cost evidence fix]
  L11 --> EM6S[WS-02 EM6 streaming/chunked redesign]
  PROF --> ARCSPEC[WS-03b/c archive boundary + baselines]
  EM6S --> ARCIMPL[WS-03d copy-forward implementation]
  ARCSPEC --> ARCIMPL
  ARCIMPL --> BRIDGE[WS-03e federated reporting bridge]
  BRIDGE --> REH[WS-04 rehearsal-at-scale copy produksi]
  EM6S --> REH
  L11 --> REH
  REH --> RUNBOOK[WS-05 final runbook + owner packet]
  RUNBOOK --> OWNERGO[Owner GO/NO-GO tertulis]
  OWNERGO --> MIG[Production migration window]
  MIG --> PM[post-migration lanes 01-17]
```

Garis dependency paling penting:

- `WS-01 -> WS-02`: cost-correction semantics mengubah scan/staging EM6; mengerjakan streaming final sebelum semantics stabil menciptakan rework.
- `WS-02 -> WS-03d`: copy-forward tetap memakai conversion/staging engine; archive-cutoff tidak menghapus blocker skala.
- `WS-03a -> cutoff decision`: cutoff tidak boleh dipilih sebelum histogram produksi.
- `WS-03e -> rehearsal GO`: crossing reports adalah correctness gate, bukan fitur opsional.
- `WS-04 -> production migration`: rehearsal copy produksi adalah final gate.
- `production migration -> post-migration lanes`: lane exact-only cleanup tetap pasca-migrasi.

## 6. Critical path dan estimasi total

Critical path implementation conservatif:

```text
WS-01 lane 11
  -> WS-02 EM6 streaming
  -> WS-03d/e archive integration + reporting bridge
  -> WS-04 rehearsal-at-scale
  -> WS-05 final runbook
  -> owner GO/NO-GO
```

Estimasi effort critical path:

| Workstream | Estimasi engineer-days | Confidence | Catatan |
|---|---:|---|---|
| WS-00 governance/copy access | 1–2 | medium | waktu owner di luar engineer-days |
| WS-01 lane 11 | 8–13 | medium | termasuk repair artifact dan rehearsal kecil |
| WS-02 EM6 streaming | 12–19 | medium-low | 10–15 implementation + 2–4 measurement |
| WS-03 archive-cutoff | 21–34 | low | implementation baru; dapat dipecah subworkstream |
| WS-04 rehearsal-at-scale | 5–8 | medium-low | tidak termasuk repeat/fix cycles |
| WS-05 runbook final | 2–4 | medium | angka final menunggu rehearsal |
| **Total critical effort** | **49–80 engineer-days** | low-medium | bukan janji tanggal kalender |

Angka ini sengaja diberi range karena implementation belum dimulai dan defect rate tidak dapat diprediksi jujur. Estimasi tidak memasukkan waktu menunggu owner decision, pengadaan akses data, repeat rehearsal setelah perubahan besar, atau lane post-migration.

## 7. Analisis parallelization

Default `AGENTS.md`: implementation serial. Program ini tidak mengubah aturan itu.

### Aman paralel sekarang

- owner decision drafting dan copy-access planning;
- production profiling setelah copy tersedia;
- desain canonical boundary manifest;
- desain fixture multi-tahun dan oracle crossing reports;
- persiapan measurement harness/rehearsal checklist;
- audit read-only terhadap edge case lane 11/EM6;
- regenerasi template runbook tanpa angka final.

### Tidak aman paralel sebagai write implementation

- WS-01 dan WS-02, karena keduanya menyentuh conversion semantics/scan/staging EM6;
- WS-02 dan WS-03d, karena copy-forward memakai output streaming/staging engine;
- dua lane apa pun yang mengubah `src/db/exact-money-*`, `src/posting.ts`, schema contract, atau artifact validator;
- implementation aktif bersamaan dengan rehearsal final, karena rehearsal harus membekukan candidate.

### Parallel owner-approved yang masih masuk akal

Bila owner secara eksplisit mengizinkan integrator-managed parallelism, yang dapat diparalelkan adalah:

```text
track implementation serial utama:
  WS-01 -> WS-02 -> WS-03 integration

track evidence/design read-only:
  profiling -> baseline/manifest oracle -> reporting fixture/oracle -> rehearsal checklist
```

Track kedua boleh menghasilkan dokumen, fixture, oracle, dan measurement, tetapi integration write tetap masuk serial melalui satu integrator. Skala besar validation run juga dapat berjalan sembari dokumentasi ditulis setelah implementation candidate dibekukan.

## 8. Perubahan priority/ordering terhadap `post-migration-sequencing-plan.md`

`docs/ops/post-migration-sequencing-plan.md` tetap menjadi master untuk ordering lane setelah migration, tetapi cross-reference awalnya harus direvisi sebagai berikut:

| Lane/group | Posisi lama | Posisi R2 | Alasan |
|---|---|---|---|
| 11 scale-cost evidence | out-of-order blocker yang disebut dalam Batch 0 | **WS-01, pre-migration blocker eksplisit dan critical path pertama** | write volume production besar; evidence EM6 tidak boleh di-seal sebelum cost semantics benar |
| EM6 streaming redesign | belum ada dalam lane 01–17 / hanya implikasi scaling review | **WS-02, pre-migration blocker P0 sebelum Batch M** | EM6 current tidak complete finite pada 100k/250k/500k |
| Archive-cutoff | desain kontingensi | **WS-03, workstream implementasi pre-migration baru** | monolithic window invalid; copy-forward menjadi path default |
| Rehearsal-at-scale copy produksi | belum menjadi gate formal; rehearsal lama berbasis fixture kecil/synthetic | **WS-04, final pre-migration gate** | copy produksi adalah satu-satunya evidence yang cukup untuk owner GO |
| Batch M production migration | setelah lane 11 saja | setelah WS-01 + WS-02 + WS-03 + WS-04 + runbook final + owner sign-off | lane 11 saja tidak cukup melawan blocker skala |
| 01–07 exact-only/static debt | post-migration serial `01 -> 02 -> 04 -> 03 -> 05 -> 06 -> 07` | tidak berubah relatif, tetapi start-nya tertunda sampai Batch M baru benar-benar selesai | mereka membutuhkan final schema/evidence state yang belum ada |
| 08–10, 13, 16, 17 core/security/operator lanes | ordering internal sesuai sequencing lama | tidak berubah relatif; tidak ditarik pre-migration | perubahan besar ini harus tidak bercampur dengan migration correctness |
| 12/15 backup retention/orphan lanes | post-migration ops/security lanes | tidak dipromosikan oleh dokumen ini, tetapi hygiene copy rehearsal wajib operational sejak WS-04 | rehearsal membuat copy besar; prosedur copy cleanup wajib, sedangkan implementation lane tetap post-migration kecuali owner memutuskan lain |
| 14 adapter observability | post-migration ops lane | tidak dipromosikan formal; observability yang dibutuhkan migration dimplementasikan dalam WS-02–WS-04 | lane 14 tetap closeout/operator diagnostics setelah migration, bukan pengganti instrumentation migration |
| EX-WA/EX-CR/EX-FR | extraction lanes setelah core correctness | tetap deferred; tidak naik prioritas | feature/privacy extraction tidak boleh bersaing dengan migration correctness |

Kesimpulan ordering: **tidak ada lane post-migration yang menjadi lebih awal secara formal**. Yang berubah adalah gate sebelum Batch M menjadi jauh lebih ketat dan explicit.

Schema caveat penting: dokumen lama memakai `user_version=905` sebagai end-state migration. Angka itu adalah baseline current chain, bukan invariant program R2. Bila implementasi archive-cutoff membutuhkan genesis/baseline schema additive atau version baru, owner harus menyetujui schema decision itu eksplisit; lane 06/07 dan semua prompt post-migration kemudian wajib direanchor terhadap final schema authority, tanpa mengubah ordering relatifnya secara diam-diam.

## 9. Gate resmi menuju production migration

Production migration hanya boleh dijadwalkan setelah semua gate berikut hijau:

1. **G0 owner access:** copy-handling, cutoff authority, dan decision owner tertulis.
2. **G1 lane 11:** cost self-poisoning fix + owner-correction artifact + regression tests + rehearsal ulang kecil.
3. **G2 EM6 scale:** streaming implementation complete pada 100k/250k/500k/1M fixture, memory bounded, resume pass, digest compatibility terbukti.
4. **G3 archive correctness:** baseline/archive/manifest/selection-aware invariants reconcile pada fixture multi-tahun.
5. **G4 reporting bridge:** crossing reports reconcile terhadap oracle atau program tetap NO-GO.
6. **G5 production-copy rehearsal:** end-to-end pass pada copy produksi nyata, termasuk rollback/restore/smoke.
7. **G6 operator readiness:** runbook final regenerated, owner packet signed, witness/rollback roles assigned.
8. **G7 final owner decision:** owner memilih GO/NO-GO tertulis berdasarkan evidence packet.

Jika satu gate gagal, default program adalah **NO-GO**, bukan menurunkan threshold diam-diam.

## 10. Owner decisions yang harus diambil sebelum implementation besar selesai

1. **Financial correction semantics lane 11:** rounded half-up compatibility cost dan owner-correction artifact disetujui.
2. **Digest strategy EM6:** byte-exact v1 tetap wajib; fallback v2 hanya bila owner menyetujui perubahan evidence-chain algorithm.
3. **Cutoff:** provisional 14 hari diterima sebagai titik awal atau diamendemen eksplisit setelah histogram produksi+rehearsal proof.
4. **Archive access:** siapa boleh query archive, latency yang dapat diterima, retention, dan restore drill cadence.
5. **Crossing reports:** apakah full federated reporting wajib sebelum cutover — rekomendasi program: ya.
6. **Copy produksi:** lokasi, encryption, access list, witness, retention, dan destruction evidence.
7. **Maintenance window dan evidence schedule:** batas freeze/closeout yang dapat diterima, margin minimal, serta pembagian evidence pre-window versus closeout yang menggantikan asumsi window monolitik lama.
8. **Rollback:** policy restore-only, quarantine/replay writes pasca-cutover, serta owner witness.
9. **Fallback full migration:** apakah full/chunked conversion tetap dipertahankan sebagai alternatif bila suatu hari terbukti masuk window.
10. **No-GO authority:** siapa yang boleh membatalkan window dan pada evidence apa.

## 11. Risiko utama program

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Copy produksi bocor/disalahgunakan | privacy/security incident | WS-00 access control, encryption, inventory copy, destruction evidence |
| Baseline inventory/accounting salah | seluruh exact DB lahir dengan saldo salah | derivation proof, reconcile to archive, fixture oracle, owner review |
| Reporting bridge double-count/missing rows | laporan lintas tahun salah | two-leg deterministic evaluation, hash/count per leg, fail-closed exports |
| Streaming digest tidak byte-exact | evidence chain EM7/EM10 tidak kompatibel | golden vector, parity matrix, owner approval wajib untuk v2 |
| Lane 11 repair mengarang cost | immutable ledger rusak secara finansial | hanya system-derived rows eligible, manual-owner-required untuk input facts, proof per row |
| Cutoff terlalu pendek | hot dataset masih besar / operasional terganggu | histogram produksi sebelum final cutoff; 14 hari provisional, 30 hari ceiling ber-evidence |
| Cutoff terlalu panjang | window migrasi membesar | measured scaling + owner tradeoff tertulis |
| Rehearsal hanya synthetic | false GO | final gate wajib copy produksi nyata |
| Implementation berubah setelah rehearsal | evidence rehearsal invalid | freeze candidate; repeat rehearsal bila semantic/command surface berubah |
| Owner decision terlambat | lane berhenti di gate | decision log dimulai sejak WS-00 |

## 12. Deliverables evidence yang wajib ada sebelum owner GO

Minimum artifact packet:

1. lane 11 implementation evidence: tests, verification, artifact scan/plan/seal sample tanpa placeholder, rehearsal report;
2. EM6 streaming evidence: golden digest parity, memory profile, completion reports 100k/250k/500k/1M, kill/resume logs;
3. production profiling report: histogram dan open-state distribution;
4. archive-cutoff evidence: archive seal, restore drill, boundary manifest, selection-aware validation, baseline reconciliation;
5. reporting bridge evidence: crossing query/export reconciliation terhadap oracle;
6. production-copy rehearsal evidence: end-to-end timings, checksums, memory/disk metrics, rollback drill, smoke results;
7. regenerated final runbook and owner decision packet;
8. final signed GO/NO-GO record.

## 13. Hubungan dengan dokumen lain

- `docs/reviews/migration-scaling-curve-2026-12.md` adalah evidence blocker skala dan sumber arithmetic window.
- `docs/reviews/scale-capacity-2026-12.md` adalah evidence blocker lane 11.
- `docs/ops/archive-cutoff-migration-design-2026-12.md` adalah desain awal archive-cutoff; program ini menaikkan statusnya menjadi implementasi wajib untuk path default.
- `docs/ops/post-migration-sequencing-plan.md` tetap master sequencing setelah migration, dengan amendemen cross-reference sesuai section 8 dokumen ini.
- `docs/ops/exact-money-production-migration-runbook.md` dan `docs/ops/migration-window-minute-by-minute.md` harus diregenerasi setelah implementation/rehearsal baru; angka lama tidak boleh dipakai untuk production decision.

## 14. Final decision

R2 mengganti pertanyaan lama “kapan window migrasi 90 menit dijalankan?” menjadi pertanyaan yang benar:

> “Apakah kita sudah memiliki migration path yang benar secara finansial, selesai secara finite pada skala produksi, terbukti pada copy data asli, dan dapat dipulihkan bila gagal?”

Sampai jawaban itu ya dengan evidence, production migration adalah **NO-GO**.
