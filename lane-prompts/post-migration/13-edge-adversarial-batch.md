# Lane 13 — Batch Perbaikan Edge/Adversarial Pasca-Migrasi

Kamu adalah lane implementasi `post-migration-13-edge-adversarial-batch` untuk repo `kasir-sendiri`. Tugasmu adalah memperbaiki enam temuan implementation yang sudah dibuktikan oleh audit edge/adversarial, tanpa melemahkan invariant exact-money, immutable journal/movement, approval exactly-once, audit evidence, backup/restore, atau kontrak post-migration. Baca `AGENTS.md`; lifecycle wajib: TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push tanpa instruksi eksplisit owner.

Grounding prompt ini diverifikasi pada HEAD baseline `748586d6c42868c5ba478ea02358ccbc11a1ce26`. Nomor baris dapat bergeser setelah lane lain merge; gunakan isi fungsi sebagai anchor utama dan verifikasi ulang `file:line` sebelum implementasi.

## 1. Precondition keras — jangan mulai sebelum semua benar

1. Migrasi produksi exact-money sudah final: schema `905`, EM-9 active, EM-10 retired, startup operational lulus `verifySchemaCoherence` pada mode operasional, dan backup final protected sudah dibuat/diverifikasi.
2. Lane post-migration `01` sampai `08` sudah selesai atau owner secara eksplisit menjadwalkan lane ini paralel tanpa overlap. Khusus lane `08-business-date-timezone`: lane itu adalah authority untuk **derivasi current business date/timezone**. Lane 13 hanya memperbaiki **validitas kalender input `YYYY-MM-DD`**. Jangan mengambil alih resolver timezone, current date, atau semantic business-date milik lane 08.
3. Jika lane `09-input-validation-hardening` sudah selesai/aktif, baca prompt dan outputnya. Lane 09 mencakup approval discount >100%, Unicode/control pada customer/contact/item display text, notes cap, schema item boundary, dan Unicode customer search. Lane 13 **tidak boleh menduplikasi** cakupan itu. Untuk ledger reference dan CSV escaping, reuse primitive shared yang dibuat lane 09 bila tersedia; bila belum tersedia, buat primitive kecil yang sempit dan jangan mengubah cakupan customer/item lane 09.
4. Jika lane `10-concurrency-race-fixes` sudah selesai/aktif, hormati refactor transaction sales-return dan approval consume dari lane itu. Lane 13 boleh menambahkan validation/guard di dalam struktur transaction baru, tetapi tidak boleh memindahkan validasi authoritative keluar transaction atau mengembalikan pre-transaction stale-read pattern.
5. Baca minimal sebelum coding:
   - `docs/reviews/edge-case-findings-r3-2026-12.md` terutama EXP-01 dan DV-01;
   - `docs/reviews/adversarial-round17-2026-12.md` terutama R17-01..R17-04;
   - `tests/adversarial-round17-probe.test.ts` sebagai baseline characterization, bukan spesifikasi akhir;
   - `tests/edge-operational-r3.test.ts` untuk failure semantics export yang sudah hijau;
   - output lane `08`, `09`, dan `10` bila sudah ada di branch kerja.
6. Jangan mengedit migration exact-money historis `901`–`905`, artifact/hash evidence, atau runbook migrasi yang sudah sealed. Schema evolution baru hanya bila benar-benar diperlukan dan mengikuti authority lane `06`; desain batch ini seharusnya tidak memerlukan schema migration.
7. Temuan audit implementation sudah sah sebagai input. Jangan “memperbaiki” probe dengan mengubah ekspektasi menjadi baseline lama; tulis test merah baru untuk invariant target, implementasi, lalu pertahankan regression final.

## 2. Matriks cakupan dan dedup lane 09

| Temuan batch 13 | Status cakupan lane 09 | Keputusan scope |
|---|---|---|
| EXP-01 impossible calendar dates | Tidak tercakup; lane 09 tidak membahas validator tanggal akuntansi/piutang/report | Masuk batch 13 |
| DV-01 drawer variance replay tidak mengikat `supersedesDecisionId` | Tidak tercakup; lane 09 hanya approval sale.price_override | Masuk batch 13 |
| R17-01 refund exact arithmetic overflow int64 + negative component defense | Tidak tercakup; lane 09 tidak membahas amount range sales return/journal | Masuk batch 13 |
| R17-02 fraud refund-frequency fixed-window timing | Tidak tercakup; lane 09 tidak menyentuh fraud rules | Masuk batch 13 |
| R17-03 ledger control/newline reference | Sebagian threat model Unicode control mirip R16-02, tetapi cakupan lane 09 hanya customer/contact/item display text, bukan journal evidence/reference | Masuk batch 13, dengan reuse primitive bila ada |
| R17-04 CSV formula injection berprefix whitespace | Tidak tercakup; lane 09 tidak menyentuh writer/export CSV | Masuk batch 13 |

Positive controls round 17 yang sudah PASS — backup manifest binding, session fixation resistance, piutang negative/allocation int64 rejection — **jangan diaudit ulang** dan jangan diubah kecuali regression akibat fix batch ini.

## 3. Invariant global yang harus tetap dijaga

- Semua money/qty tetap exact decimal/bigint; tidak ada floating-point baru.
- SQLite signed int64 adalah hard persistence boundary minimum. Lane ini tidak menetapkan ceiling bisnis yang lebih kecil; bila owner ingin ceiling operasional seperti maksimum rupiah per dokumen, itu keputusan produk terpisah.
- Journal/movement/document yang sudah commit tetap immutable. Perbaikan berlaku untuk write baru; data historis kotor hanya dilaporkan lewat analyzer/read-only ops artifact, tidak di-rewrite diam-diam.
- Idempotency retry exact tetap replay; payload berbeda tetap conflict. Approval payload snapshot/hash tidak boleh diubah untuk row historis.
- Error input baru harus deterministic, tidak membocorkan secret/approval code, dan HTTP boundary tetap menghasilkan structured JSON 400 untuk validation failure, bukan partial CSV/200.
- Fraud detection adalah detective control. Perubahan window semantics tidak boleh menghapus finding historis atau melemahkan severity/threshold eksisting.

## 4. Inventory defect dan desain fix

### EA-01 / EXP-01 — Export/report menerima tanggal kalender mustahil

Evidence: `docs/reviews/edge-case-findings-r3-2026-12.md` bagian EXP-01. Probe menunjukkan `/api/accounting/trial-balance/export?to=2026-02-29`, `/api/accounting/income-statement/export?to=2026-04-31`, `/api/piutang/open-items/export?asOfDate=2026-02-29`, dan JSON `/api/piutang/open-items?asOfDate=2026-02-29` semuanya 200, padahal tanggal itu tidak ada pada kalender 2026.

Titik kode nyata:

- `src/server/http.ts:2475-2478` — `optionalQueryDate()` hanya memeriksa regex bentuk `YYYY-MM-DD`.
- `src/server/http.ts:2618-2628` — `reportFilter()` memakai helper itu untuk `from`, `to`, dan `asOf` pada report accounting/stock.
- `src/accounting/read-models.ts:124-127` — `assertDate()` memakai regex + `Date.parse`; JavaScript menormalisasi overflow day ke bulan berikutnya.
- `src/receivables/read-models.ts:8` — helper `day` memakai pola yang sama untuk `asOfDate`/date input piutang.
- `src/server/receivables-routes.ts:145-161` — open-items JSON/export meneruskan `asOfDate` mentah dan memakainya pada filename.
- `src/accounting/journal-service.ts:85` — validasi `documentDate` journal juga memakai `Date.parse` tanpa round-trip kalender.
- `src/customer-credit/service.ts:103-106` — helper `businessDate()` customer-credit memakai pola lemah yang sama.
- Pola yang benar sudah ada di `src/customer-credit/policy.ts:154-160`: parse komponen, buat `Date.UTC`, lalu bandingkan year/month/day hasil round-trip.

Desain target:

1. Buat satu pure shared validator kalender, misalnya `src/lib/calendar-date.ts`, dengan API eksplisit seperti `assertIsoCalendarDate(value: string, label: string): void` dan/atau `isIsoCalendarDate(value: string): boolean`. Validator wajib:
   - menolak non-string dan bentuk selain exact `YYYY-MM-DD`;
   - memecah year/month/day numerik;
   - membuat `Date.UTC(year, month - 1, day)`;
   - membandingkan `getUTCFullYear()`, `getUTCMonth()`, dan `getUTCDate()` dengan input;
   - menerima leap date sah seperti `2028-02-29` dan menolak `2026-02-29`, `2026-04-31`, month `00`/`13`, day `00`.
2. Jika lane 08 sudah membuat `src/lib/business-date.ts`, letakkan/re-export pure calendar validator di modul yang sama atau impor dari sana. Jangan membuat dua implementasi round-trip yang berbeda. Lane 13 tetap tidak mengubah resolver timezone/current date.
3. Pakai validator shared di semua titik date-only input yang disebut di atas: HTTP query, accounting read-model filter, receivables read-model, journal document date, dan customer-credit business date. Setelah implementasi, lakukan `rg "Date\\.parse\\(` src/` dan klasifikasikan setiap sisa pemakaian: arithmetic timestamp boleh tetap; date-only validation tidak boleh memakai `Date.parse` sebagai satu-satunya validity check.
4. Pertahankan perbandingan range lexicographic yang sudah ada setelah date valid, misalnya `from > to` di `src/accounting/read-models.ts:129-132`; canonical `YYYY-MM-DD` aman dibandingkan lexicographic.
5. Jangan mengubah filename happy path selain memastikan input invalid tidak pernah mencapai export. Filename yang sah tetap stabil agar browser/API test existing tidak regresi.
6. Jangan menyapu timestamp `settledAt` atau instant ISO dalam lane ini; itu berbeda dari date-only calendar validation dan sebagian terkait lane 08.

Test plan wajib:

- Unit validator: `2028-02-29` accepted; `2026-02-29`, `2026-04-31`, `2026-00-10`, `2026-13-10`, `2026-01-00`, `not-a-date` rejected.
- HTTP regression untuk accounting trial-balance/income-statement JSON dan export: impossible date menghasilkan 400 JSON validation, tidak ada `content-disposition`, tidak ada BOM/partial CSV.
- HTTP regression `/api/piutang/open-items` dan `/export`: impossible `asOfDate` ditolak 400; leap date valid `2028-02-29` diterima sesuai fixture.
- Service-level journal/customer-credit date validation menolak impossible date sebelum write; tidak ada partial business row/audit.
- Test existing `tests/edge-operational-r3.test.ts` failure semantics harus tetap pass.

### EA-02 / DV-01 — Drawer-variance replay tidak mengikat `supersedesDecisionId`

Evidence: `docs/reviews/edge-case-findings-r3-2026-12.md` bagian DV-01. Replay dengan key sama dan payload sama kecuali field `supersedesDecisionId` yang hilang tetap dianggap replay sukses.

Titik kode nyata:

- `src/accounting/drawer-reconciliation.ts:338-346` — `decisionPayload()` tidak memasukkan `supersedesDecisionId`, sehingga approval evidence/hash tidak mengikat target koreksi yang dilihat approver.
- `src/accounting/drawer-reconciliation.ts:421-436` — insert decision sudah menyimpan `input.supersedesDecisionId ?? null` ke kolom `supersedes_decision_id`.
- `src/db/accounting-migration.ts:139-154` — schema memang memiliki `supersedes_decision_id` dan unique active decision per cash session.
- `src/accounting/drawer-reconciliation.ts:584-590` — replay lookup hanya membaca `cash_session_id`, `decision`, `reason`, `journal_id`; comparison tidak membaca/mencocokkan `supersedes_decision_id`.
- `src/accounting/drawer-reconciliation.ts:498-504` — supersede mengubah decision lama menjadi `superseded`, insert decision baru, consume approval, dan menulis audit; karena itu replay false-positive menyembunyikan perbedaan payload yang material.

Desain target:

1. Masukkan field eksplisit `supersedesDecisionId: input.supersedesDecisionId ?? null` ke `decisionPayload()`. Jangan memakai absent/undefined sebagai semantic implicit; presence dan absence harus canonical. Payload approval baru dengan target supersede berbeda dari payload tanpa supersede.
2. Ubah replay query menjadi juga membaca `supersedes_decision_id AS supersedesDecisionId`. Bandingkan normalized value `input.supersedesDecisionId ?? null` dengan stored `null`/string. Semua kombinasi berikut harus conflict: key sama tetapi target berbeda, key sama tetapi target dihilangkan, key sama tetapi target ditambahkan.
3. Tidak perlu schema migration: kolom yang dibutuhkan sudah ada. Jangan rewrite payload/hash approval historis. Jika ada row approval historis yang payloadnya tidak memuat field baru, consumption mengikuti lifecycle existing; jangan memutasi evidence.
4. Pertahankan error existing `idempotency key reuse with different drawer decision payload` atau turunan jelas yang sama semantiknya. Jangan expose isi approval code.
5. Seluruh comparison tetap terjadi sebelum mutation supersede/reversal. Failure harus atomic: tidak ada journal reversal, update status, insert decision, consume approval, atau audit success.

Test plan wajib:

- Red test direct service: decision pertama active; decision kedua dengan key K dan `supersedesDecisionId` target pertama commit; retry key K tanpa field harus conflict.
- Variasi: target berbeda dan target ditambahkan pada retry juga conflict; retry byte-identical dengan target sama tetap replay result yang sama.
- Approval integration: payload approval untuk supersede mengandung target eksplisit; approval yang dibuat untuk target A tidak dapat dipakai untuk target B.
- Atomicity: setelah conflict, decision lama tetap active, tidak ada decision baru tambahan, tidak ada reversal journal baru, dan approval tidak consumed.

### EA-03 / R17-01 — Refund exact arithmetic melewati signed int64 tanpa domain guard

Evidence: `docs/reviews/adversarial-round17-2026-12.md` R17-01; probe `tests/adversarial-round17-probe.test.ts:88-117`. `computeReturnLineComputation()` dapat menghasilkan `9223372036854775808` (`2^63`) tanpa error, dan direct negative component yang masuk ke builder dapat hilang karena builder hanya memasukkan komponen positif.

Titik kode nyata:

- `src/sales-returns/exact-math.ts:34-43` — `targetMinor()` dan `discountTargetMinor()` menghitung bigint arbitrary precision dari qty/price exact decimal.
- `src/sales-returns/exact-math.ts:45-64` — `computeReturnLineComputation()` mengembalikan `grossReversalMinor`, `discountReversalMinor`, `refundMinor`, dan `costReversalMinor` tanpa signed int64 range guard.
- `src/sales-returns/service.ts:93-101` — service memakai calc per line lalu menjumlahkan `refundTotalMinor` dan `costTotalMinor` tanpa guard aggregate.
- `src/sales-returns/journal.ts:18-39` — builder menjumlahkan gross/discount/cost lintas lines, tetapi hanya mem-push line bila amount >0; negative input yang disuntikkan langsung dapat ter-skip alih-alih ditolak.
- `src/sales-returns/service.ts:187-202` — journal lines dan `refund_total_minor`/`inventory_cost_total_minor` ditulis dalam satu transaction; failure storage yang terlambat berisiko menjadi availability edge/error tidak deterministik.
- `src/accounting/journal-service.ts:184-210` — validasi line journal menolak negative dan tidak balanced, tetapi tidak memeriksa int64 untuk debit/credit maupun total.
- `src/lib/sqlite-bigint.ts:1-15` — helper `SQLITE_INT64_MAX`, `SQLITE_INT64_MIN`, dan `assertSqliteInt64Range()` sudah tersedia; reuse, jangan menduplikasi constant.

Desain target:

1. Guard **component-level** sedekat mungkin dengan computation: setiap `grossReversalMinor`, `discountReversalMinor`, `refundMinor`, dan `costReversalMinor` yang dihasilkan harus berada dalam signed int64. Error harus domain/deterministic, misalnya `refund amount exceeds sqlite int64 range`, bukan error binding SQLite.
2. Guard **aggregate-level** di `prepareCreate()` untuk `refundTotalMinor` dan `costTotalMinor`, karena beberapa line yang masing-masing valid dapat menjumlah melampaui int64.
3. Harden `buildSalesReturnJournalLines()` sebagai defense-in-depth:
   - setiap input `grossReversalMinor`, `discountReversalMinor`, `costReversalMinor`, `cashAmountMinor`, dan `externalAmountMinor` harus bigint, non-negative, dan dalam int64;
   - negative component tidak boleh diam-diam di-drop;
   - aggregate gross/discount/cost juga harus dalam int64 sebelum line dibuat;
   - nilai nol tetap boleh absent sesuai semantics existing, terutama damaged-only return tanpa inventory/COGS.
4. Harden central journal validation di `validateLines()`: debit/credit individual dan `totalDebit`/`totalCredit` harus dalam int64 sebelum insert. Ini melindungi correction/direct journal path juga tanpa mengubah balancing semantics.
5. Jangan membuat silent clamp, round-down, modulo, atau conversion ke number. BigInt exact tetap dipakai; overflow harus fail-fast.
6. Jangan menetapkan ceiling bisnis baru tanpa owner decision. Lane ini hanya menegakkan hard persistence/domain boundary signed int64.

Test plan wajib:

- Unit exact-math: input probe `unitPriceText='92233720368547758.08'`, qty `1.000000` menghasilkan error domain sebelum value keluar; nilai tepat `9223372036854775807` masih representable pada pure boundary test bila fixture dapat dibangun tanpa melanggar invariant lain.
- Unit builder: negative `costReversalMinor`/`grossReversalMinor`/`discountReversalMinor` ditolak; zero cost damaged-only tetap valid; aggregate multi-line yang melewati int64 ditolak.
- Service integration: failure terjadi sebelum transaction business write/commit atau di dalam transaction dengan rollback penuh; tidak ada `sales_return_documents`, lines, movements, allocation, claim, journal, atau audit success.
- Journal-service unit: debit/credit `2^63` dan total balanced yang melewati int64 ditolak deterministic.
- Positive control piutang allocation int64 pada probe round 17 tetap pass.

### EA-04 / R17-02 — Fraud refund-frequency memakai fixed tumbling window

Evidence: `docs/reviews/adversarial-round17-2026-12.md` R17-02; probe `tests/adversarial-round17-probe.test.ts:150-176`. Empat refund dalam rentang empat menit hilang bila dibelah 2+2 di sekitar fixed bucket boundary.

Titik kode nyata:

- `src/fraud/refund-rules.ts:50-52` — `windowIndex()` memakai `Math.floor(timestamp / (days * DAY_MS))`; ini fixed epoch bucket.
- `src/fraud/refund-rules.ts:81-102` — `groupsByWindow()` memasukkan bucket ke key actor/location.
- `src/fraud/refund-rules.ts:104-112` — `activeActorsByWindow()` juga memakai bucket opened_at fixed.
- `src/fraud/refund-rules.ts:114-149` — `evaluateFrequency()` menghitung count, peer baseline, severity, window metadata, dan dedup key dari fixed bucket.
- `src/fraud/policy.ts:31` dan `src/fraud/policy.ts:128` — policy bernama `windowDays` dengan default 7; nama/konfigurasi naturally berarti periode rolling, bukan epoch bucket.
- Perhatian: `groupsByWindow()` juga dipakai rule lain seperti refund value share di `src/fraud/refund-rules.ts:165+`; jangan mengubah semantics rule lain dalam lane ini.

Desain target:

1. Ubah hanya `af07.refund_frequency` ke rolling window. Jangan memakai ulang/mengubah global `groupsByWindow()` bila itu mengubah `af07.refund_value_share` atau `af07.damaged_no_restock`; buat path grouping khusus frequency agar blast radius jelas.
2. Definisikan semantics tertulis: untuk setiap refund document sebagai anchor `end`, window adalah interval waktu inklusif `[endMs - windowDays * 86400000, endMs]`. Hitung semua refund actor/location yang timestamp-nya berada dalam interval itu. Implementasikan dengan sort + two-pointer/index binary search; jangan scan tidak terkontrol untuk dataset besar.
3. Peer comparison harus memakai interval rolling yang sama:
   - actor peer aktif bila memiliki cash session yang overlap window (`opened_at <= windowEnd` dan `closed_at IS NULL OR closed_at >= windowStart`);
   - count refund peer dihitung dalam `[windowStart, windowEnd]`, bukan fixed bucket;
   - rumus threshold existing `max(warningCount, floor(peerMedian * peerMultiplier) + 1)` dipertahankan kecuali owner memutuskan lain.
4. Hindari duplicate noise dari window overlapping:
   - kelompokkan candidate windows yang overlap/beririsan untuk actor+location yang sama menjadi cluster;
   - pilih representative deterministic: count terbesar, tie-break earliest end lalu first document id;
   - burst yang benar-benar terpisah oleh lebih dari `windowDays` dapat menghasilkan cluster terpisah;
   - scan ulang atas data yang sama harus menghasilkan dedup key stabil dan tidak menambah finding duplicate.
5. Metadata finding harus jujur: `windowStart`/`windowEnd` adalah timestamp dokumen aktual atau boundary rolling yang jelas, bukan synthetic epoch bucket edge. Tambahkan context seperti `windowSemantics: 'rolling'` dan `ruleVersion` bump ke `2` agar finding baru tidak tertukar dengan v1 fixed-bucket. Dedup key harus memakai `v2` dan identity window stabil.
6. Dokumentasikan semantics baru di docs anti-fraud/runbook yang relevan. Tidak perlu backfill atau menghapus finding v1 historis; scan berikutnya dapat menghasilkan finding v2 untuk pola yang sebelumnya terlewat, dan itu harus dijelaskan sebagai deteksi baru, bukan regression data.
7. Jangan mengubah policy timezone fraud dalam lane ini. Lane 08 secara eksplisit menyatakan window fraud UTC disengaja; rolling window tetap dihitung pada timestamp UTC instants.

Test plan wajib:

- Regression adversarial: empat refund dalam empat menit yang dibelah 2+2 melintasi old fixed boundary kini menghasilkan finding; empat refund dalam satu bucket tetap menghasilkan tepat satu finding setelah scan ulang/idempoten.
- Boundary exact: refund tepat pada `endMs - windowDays*DAY_MS` masuk; refund satu ms sebelum window tidak masuk.
- Negative control: dua burst masing-masing di bawah threshold dan terpisah lebih dari `windowDays` tidak menghasilkan finding.
- Peer baseline rolling: actor dengan session overlap dan refund dalam interval yang sama memengaruhi peer median; actor yang session-nya tidak overlap tidak ikut.
- Dedup/noise: overlapping candidates dari satu burst tidak menghasilkan banyak finding; scan ulang tidak duplicate.
- Existing tests `tests/anti-fraud-refund-rules.test.ts` diperbarui hanya untuk ekspektasi semantics v2 yang memang berubah; positive value-share/damaged rules tetap pass tanpa semantic change.
- Performance smoke fixture besar (misalnya ribuan return documents) tidak quadratic tanpa kontrol; ukur cukup untuk membuktikan scan batch masih layak dalam test environment.

### EA-05 / R17-03 — Ledger reference validation tidak menolak control/newline text

Evidence: `docs/reviews/adversarial-round17-2026-12.md` R17-03; probe `tests/adversarial-round17-probe.test.ts:134-147`. SQL-shaped reference aman sebagai data parameter, tetapi `\r\n` dan ANSI escape tersimpan byte-for-byte di journal dimensions.

Titik kode nyata:

- `src/accounting/journal-service.ts:74-77` — `assertText()` hanya non-empty dan max length, tanpa charset/control validation.
- `src/accounting/journal-service.ts:79-86` — `sourceType`, `sourceId`, `idempotencyKey`, dan `documentDate` divalidasi di input journal; `sourceId` dapat memuat control text.
- `src/accounting/journal-service.ts:184-210` — `validateLines()` memeriksa account mapping dan presence required dimensions, tetapi tidak memvalidasi charset string dimensions.
- `src/accounting/journal-service.ts:213-249` — `insertJournalLines()` mempersistensi `dimensions.sourceLineId`, `transferReference`, `paymentChannelCode`, `taxRule`, dan `memo` apa adanya.
- `src/accounting/journal-service.ts:296-323` — `input.sourceId` disimpan ke `accounting_journal_entries.source_id`.
- `src/server/http.ts:2546-2562` — correction HTTP meneruskan `dimensions` object langsung setelah `asRecord`, sehingga central journal-service validation adalah boundary yang tepat.
- Lane 09 memang merancang Unicode helper untuk customer/item, tetapi ledger reference berada di luar cakupan itu; reuse helper bila output lane 09 sudah ada.

Desain target:

1. Buat/reuse helper reference/evidence text, misalnya `assertReferenceText(value, label, max = 200)`. Kebijakan minimal:
   - string non-empty setelah trim dan max length existing;
   - reject semua Unicode `\p{Cc}` dan `\p{Cf}`, termasuk NUL, CR, LF, tab, ANSI escape/C1, ZWSP/ZWNJ/ZWJ, bidi controls;
   - reject juga U+2028/U+2029 karena mereka line/paragraph separator walau bukan `Cc`;
   - jangan menolak Unicode bisnis visible seperti `É`, `山田`, atau emoji pada field yang memang free/evidence text;
   - jangan normalize atau strip diam-diam; input invalid harus error.
2. Terapkan ke `sourceId` journal dan reference-like persisted dimensions minimal `sourceLineId` dan `transferReference`. Evaluasi juga `paymentChannelCode`, `counterpartyId`, `counterpartyType`, dan `taxRule` sebagai code-like fields bila nilai string; jangan memperluas ke `memo`/reason multiline kecuali owner memutuskan policy terpisah.
3. SQL-shaped printable seperti `adj-doc';DROP TABLE...--` harus tetap diterima sebagai data biasa. Test positive control ini penting agar fix tidak salah arah menjadi SQL blacklist; parameterizationlah yang menangani SQL.
4. Karena journal immutable, jangan rewrite row historis yang sudah kotor. Buat analyzer read-only/dry-run di `ops/` atau script test utility yang melaporkan `source_id`, `source_line_id`, dan `transfer_reference` historis mengandung control/format chars. Output terurut deterministic dan tidak memuat secret; eksekusi repair produksi tetap owner gate.
5. Pada presentation/export boundary, jangan mengubah data master. Bila ditemukan path operator/export line-oriented yang menampilkan legacy control refs, gunakan escaping representasional yang jelas (misalnya `\r`, `\n`, `\u001b`) tanpa mengubah stored evidence. Scope minimal hanya bila path tersebut sudah ada; jangan membangun UI baru di lane ini.

Test plan wajib:

- Direct journal/correction: `sourceLineId` berisi `\r\n`, ANSI escape, NUL, bidi control, U+2028 ditolak sebelum insert; tidak ada journal/partial audit success.
- SQL-shaped printable source id/reference diterima, tabel tetap ada, dan data round-trip byte-for-byte.
- Unicode visible valid tetap diterima bila field memang evidence text; tidak ada silent normalization.
- Existing dirty fixture terbaca oleh analyzer dan laporan deterministic; analyzer tidak menulis.
- Regression probe adversarial lama boleh berubah ekspektasi menjadi rejection final; positive SQL-parameterization assertion harus tetap hijau.

### EA-06 / R17-04 — CSV formula escaping hanya memeriksa byte pertama

Evidence: `docs/reviews/adversarial-round17-2026-12.md` R17-04; probe `tests/adversarial-round17-probe.test.ts:239-256`. `=cmd|...` dinetralkan, tetapi `\t=cmd|...` tidak karena writer hanya menguji karakter pertama.

Titik kode nyata:

- `src/server/report-csv.ts:6-12` — server `csvCell()` menambahkan apostrophe hanya jika byte pertama `=`, `+`, `-`, atau `@`; lalu quoting normal.
- `src/server/report-csv.ts:14-20` dan `:90-92` — semua server CSV export memakai `csvText()`/`csvDownload()`.
- `src/server/report-csv.ts:120-140` — piutang aging export memuat `customerName`, salah satu free-text surface yang relevan.
- `src/client/screens/admin/accounting-model.ts:121-130` — client report export menduplikasi logic `csvCell()` yang sama. Client-generated CSV harus konsisten, tetapi client bukan security authority untuk server export.
- Probe sudah memetakan bahwa product name tidak reachable pada server stock-card export saat ini; tetap perbaiki primitive karena field free-text masa depan/import/legacy dapat mencapai writer.

Desain target:

1. Ekstrak satu pure shared CSV cell/text helper, misalnya `src/lib/csv-text.ts`, agar server dan client tidak menyimpan dua implementasi yang dapat drift. Server wrapper tetap boleh menangani BOM/Buffer di `src/server/report-csv.ts`; client memakai pure helper yang sama tanpa dependency Node `Buffer`.
2. Formula detection harus melihat karakter berbahaya setelah leading whitespace/control/invisible chars, bukan hanya byte pertama. Pendekatan yang disarankan:
   - buat view detection dengan prefix whitespace/control/format yang di-skip hanya untuk deteksi, bukan mengubah data;
   - bila karakter pertama yang tersisa adalah `=`, `+`, `-`, atau `@`, prefix apostrophe pada cell asli;
   - pertahankan pengecualian numeric murni agar `-123` tidak berubah; nilai numerik berprefix whitespace boleh diputuskan conservatively, tetapi harus didokumentasikan dan dites.
3. Jangan strip atau trim data. Output sel yang berbahaya menjadi `'${originalText}` sehingga byte pertama cell adalah apostrophe, lalu terapkan quote escaping normal. Round-trip data non-dangerous tidak berubah.
4. Pertahankan quote/comma/CRLF escaping existing dan BOM UTF-8 server. Jangan mengubah filename validation di `csvAttachmentHeaders()`.
5. Sinkronkan server dan client implementation melalui import shared helper; bila bundling client tidak dapat mengimpor modul server, shared pure module adalah solusi, bukan copy-paste ketiga.

Test plan wajib:

- Unit matrix writer: `=cmd`, `+cmd`, `-cmd`, `@cmd`, `\t=cmd`, ` =cmd`, `\r\n=cmd`, zero-width/control-prefixed `=cmd` semuanya memiliki apostrophe sebelum payload asli.
- Numeric regression: `123`, `-123`, `12.34` tidak diberi apostrophe; text `-abc` tetap dinetralkan sesuai policy formula-like existing.
- CSV structural regression: comma, quote, CR/LF tetap quoted/escaped dengan benar; output rows berakhir CRLF seperti existing.
- Server piutang open-items export dengan customer/legacy fixture berbahaya menghasilkan cell yang dinetralkan; status/header/content-disposition tidak berubah.
- Client accounting CSV memakai helper yang sama; test bytes/text identical untuk fixture matrix.
- Positive control existing `=cmd` customer-name export tetap pass.

## 5. Urutan eksekusi yang direkomendasikan

Implementasi serial; setiap task memakai TDD red-green-refactor dan commit terpisah.

1. **Task 1 — shared calendar-date primitive + EXP-01.** Red tests validator/HTTP, implement helper shared, terapkan ke accounting/receivables/journal/customer-credit date-only validators, lalu audit `Date.parse` residual.
2. **Task 2 — DV-01 replay binding.** Red tests replay/approval supersede, tambahkan canonical payload field dan comparison `supersedes_decision_id`, verify atomicity.
3. **Task 3 — R17-01 refund/journal int64 guards.** Red tests exact-math/builder/journal/service atomicity, tambahkan range/non-negative guards memakai `assertSqliteInt64Range()`.
4. **Task 4 — R17-04 shared CSV escaping.** Red tests writer matrix/server/client, ekstrak shared pure helper, terapkan server+client.
5. **Task 5 — R17-03 ledger reference controls.** Red tests control rejection/SQL positive/Unicode round-trip, tambahkan reference text validation central, buat analyzer read-only untuk legacy rows.
6. **Task 6 — R17-02 rolling refund frequency.** Red tests timing bypass/boundary/dedup/peer rolling, implement frequency-only rolling evaluator dengan `ruleVersion=2`, update docs anti-fraud.
7. **Task 7 — final regression, ops evidence, review.** Jalankan seluruh probe/test target, pastikan positive controls round 17 tetap pass, jalankan `npm run verify`, lalu `code-review-and-quality` sebelum ownership gate Patrick.

Urutan ini sengaja meletakkan perubahan fraud paling akhir karena ia paling behaviorally invasive dan lebih mudah diverifikasi setelah invariant input/money/reference stabil.

## 6. Ops/migration artifacts yang wajib disiapkan

1. Analyzer read-only ledger control-reference historis dengan output JSON/CSV deterministic: table/column/id, jenis control char, panjang, hash/reference redacted bila perlu. Tidak ada auto-repair.
2. Catatan release/ops bahwa fraud `af07.refund_frequency` v2 berubah dari tumbling bucket ke rolling window; finding v2 baru pada data historis adalah expected detection improvement.
3. Jika lane menambahkan shared helper baru, dokumentasikan ownership-nya singkat di docs architecture/security yang relevan agar lane input-validation berikut tidak membuat duplikat ketiga.
4. Tidak ada backfill/destructive migration untuk batch ini. Tidak ada rewrite journal/document historis.

## 7. Larangan eksplisit

- Jangan mengubah semantics fixed-window `af07.refund_value_share` atau `af07.damaged_no_restock` tanpa owner decision terpisah.
- Jangan menjadikan SQL-shaped string sebagai forbidden pattern; itu bukan defense yang benar dan akan memecahkan evidence printable yang sah.
- Jangan menyamakan ledger reference validation dengan customer display-name normalization; threat model dan immutable evidence berbeda.
- Jangan memakai `Number()` untuk money/qty besar, clamp overflow, atau bergantung pada SQLite storage error sebagai validation utama.
- Jangan mengubah approval payload/hash historis, journal lines, movements, sale/return documents, atau audit rows yang sudah commit.
- Jangan menambah schema migration kecuali benar-benar terbukti tidak ada jalan additive-safe; desain ini sengaja menghindari migration.
- Jangan push branch, membuka PR, atau mengeksekusi repair produksi tanpa owner gate.

## 8. Verifikasi akhir wajib

1. Test target per task harus pass dan test merah awal harus benar-benar terlihat gagal sebelum implementasi.
2. `node --test tests/adversarial-round17-probe.test.ts` boleh diperbarui/dipertahankan sesuai convention repo, tetapi executable pass harus mencerminkan invariant final, bukan baseline exploit lama.
3. `npm run verify` wajib pass dari root repo sebelum klaim selesai.
4. Laporkan ringkas: enam temuan, file utama yang berubah, residual risk, hasil verify, dan commit hash. Berhenti di ownership gate Patrick; jangan merge/push.
