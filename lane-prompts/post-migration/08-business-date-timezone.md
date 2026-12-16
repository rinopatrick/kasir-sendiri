Kamu lane `post-migration-business-date-timezone`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib: TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push.

PRECONDITION KERAS — jangan mulai implementasi sebelum semua benar:
1. Migrasi produksi exact-money sudah selesai pada database produksi: schema `905`, `exact_money_em10_retirement_state.status='retired'`, post-migration smoke pass, backup final protected dibuat/diverifikasi.
2. Lane exact-money post-migration 01-07 sudah selesai atau Patrick secara eksplisit menjadwalkan lane ini paralel; jangan menimpa pekerjaan exact-only/static-baseline yang masih aktif.
3. Lane ini bukan lane migrasi produksi. Jangan menjalankan migrasi produksi, jangan memodifikasi database produksi, dan jangan mengeksekusi repair data historis di produksi. Implementasi boleh menyiapkan analyzer/dry-run dan mekanisme aman, tetapi eksekusi produksi tetap membutuhkan runbook/owner gate terpisah.
4. Baca `docs/reviews/edge-case-findings-2026-12.md` bagian BD-01 terlebih dahulu. Audit itu sudah membuktikan reproduksi pada instant `2026-12-06T17:30:00.000Z` (`2026-12-07 00:30 Asia/Jakarta`): sale journal yang seharusnya `documentDate='2026-12-07'` tercatat `'2026-12-06'`, payment piutang default salah tanggal, dan `receivedAt='2026-12-07'` eksplisit salah ditolak sebagai future. Jangan menduplikat audit; bangun di atasnya.

BASIS EVIDENCE HEAD: inventaris ini digrounding pada commit `caeba6041f1636e9d79ea11df66ec547c31d3d7f`. Verifikasi ulang line numbers di branch kerja sebelum mengedit karena lane lain dapat menggeser baris.

Spec anchors yang mengikat desain:
- `docs/specs/2026-12-03-accounting-core.md:86-89` — `document_date` adalah tanggal ekonomis; `posted_at` timestamp server immutable; backdating hanya lewat permission/policy.
- `docs/design/receivables-core-implementation-spec.md:330` — journal payment memakai `received_at` sebagai tanggal ekonomis; `:495-499` — future/backdate policy, aging memakai business date, dan fallback recognition-date adalah owner decision bila amendment accounting ditolak.
- `docs/specs/2026-12-02-piutang-pelanggan-kredit.md:207-208,301-303` — `received_at` boleh masa lalu, `recorded_at` server immutable, recording location/actor dicatat apa adanya, attribution piutang/journal mengikuti origin location invoice, dan dokumen immutable dengan reversal/correction.
- `docs/design/reminder-notifikasi-piutang.md:123-124` dan `:307-310` — timezone disimpan sebagai nama IANA per tenant/lokasi, default `Asia/Jakarta`, hari bisnis adalah tanggal lokal zona itu, dan offset `+7` tidak boleh di-hardcode selamanya.

## Inventory defect dan non-defect

### A. Defect utama: current business date diambil dari UTC

Semua pola berikut memakai `new Date().toISOString().slice(0, 10)` sebagai tanggal bisnis/ekonomi. Untuk `Asia/Jakarta`, ini salah selama `00:00:00-06:59:59 WIB`, yaitu `17:00:00-23:59:59 UTC` hari kalender sebelumnya.

1. Sales dan piutang:
   - `src/accounting/sale-posting.ts:219` — `documentDate` journal penjualan.
   - `src/payments.ts:725` — `transactionDate` penjualan kredit; tanggal ini mengalir ke evaluasi kredit, resolusi due date, approval payload, dan `receivable_documents.document_date`.
   - `src/receivables/receivable-service.ts:180` — default `receivedAt` payment piutang.
   - `src/receivables/receivable-service.ts:313` — “today” untuk hitungan `backdateDays`.
   - `src/receivables/receivable-service.ts:341` — “today” untuk future-date guard.
   - `src/receivables/receivable-service.ts:723` — default `receivedAt` dokumen reversal payment.
   - `src/receivables/read-models.ts:11` — default `today()` untuk aging/open-items/exposure bila caller tidak memberi `asOfDate`.
2. Accounting journal:
   - `src/accounting/journal-service.ts:88` — “today” pada guard operational backdating.
   - `src/accounting/journal-service.ts:508` — default `documentDate` journal reversal.
   - `src/accounting/journal-service.ts:554` — default `documentDate` journal correction.
   - `src/accounting/inventory-posting.ts:23-24` — helper `today()` UTC; dipakai oleh purchase (`:82`), transfer (`:107`), adjustment (`:139`), inventory reversal (`:259`), dan exact adjustment/opname (`:296`).
   - `src/accounting/drawer-reconciliation.ts:475` — reversal journal saat keputusan variance disupersede.
   - `src/accounting/drawer-reconciliation.ts:625` — journal keputusan variance drawer.
   - `src/accounting/custody.ts:180` — journal settlement evidence. Jangan hanya mengganti dengan “today” lokal: input memiliki `settledAt` timestamp; tanggal ekonomi yang benar adalah business date dari `settledAt` pada timezone lokasi settlement, kecuali implementasi menemukan spec tertulis yang menyatakan lain.
   - `src/accounting/read-models.ts:848` — default `asOf` clearing aging.
3. Retur penjualan:
   - `src/sales-returns/service.ts:197` — journal retur.
   - `src/sales-returns/reversal.ts:112` — journal reversal retur.
   - `src/sales-returns/claims.ts:59` — journal claim repayment.
4. Route/read default:
   - `src/server/receivables-routes.ts:151` — default `asOfDate` open-items.
   - `src/server/receivables-routes.ts:160` — default `asOfDate` export.
   - `src/server/customer-credit-routes.ts:50` — default `asOfBusinessDate` evaluasi kredit.
5. Client cosmetic/input default — bukan authority akhir, tetapi harus konsisten dengan server:
   - `src/client/screens/admin/AccountingScreen.tsx:59` — default tanggal report.
   - `src/client/screens/customer/CreditEvaluationPanel.tsx:19` — default transaction date form evaluasi kredit.
6. User-facing cosmetic:
   - `src/server/http.ts:2600` — fallback tanggal filename CSV. Ini bukan economic recognition, tetapi filename operasional harus memakai tanggal business server yang sama setelah helper tersedia; jangan meninggalkan UTC hanya karena “cosmetic”.
7. Scale/rehearsal tooling yang memakai tanggal bisnis:
   - `scripts/scale/benchmark-piutang-p1-3.ts:279-285` — benchmark memberi nama nilai `businessDate` dari UTC current date dan memakainya untuk seed piutang. Tool ini harus menerima tanggal eksplisit/fixed atau memakai resolver business date agar rehearsal lintas midnight tidak mengajarkan pola yang salah.
   - `scripts/scale/rehearse-production-scale.ts:566-574` — request payment rehearsal mengisi `receivedAt` eksplisit dari UTC current date. Lebih aman omit field dan biarkan server-default authority bekerja, atau gunakan tanggal business server.

`scripts/check-exact-money-static.ts:617` dan `scripts/write-exact-money-static-baseline.ts:37` juga memakai UTC current date, tetapi itu tanggal governance/expiry artifact static-guard, bukan tanggal ekonomi/bisnis operasional. Jangan memasukkannya ke repair BD-01 kecuali owner secara eksplisit ingin semua tanggal operasional artifact memakai zona lokal.

### B. Defect terkait: periode dokumen memakai UTC atau timezone OS

Ini bukan pola `slice(0,10)`, tetapi tetap business-date authority yang salah/rapuh:

- `src/sales-returns/refs.ts:4-5` — periode referensi `MMYY` memakai `getUTCMonth()`/`getUTCFullYear()`, sehingga nomor dokumen retur berpindah bulan pada midnight UTC, bukan midnight business timezone.
- `src/posting.ts:589-592` — periode `MMYY` reference movement memakai `getMonth()`/`getFullYear()` server-local OS. Ini bukan UTC bug, tetapi bergantung pada konfigurasi OS host dan dapat berbeda dari timezone bisnis yang dikonfigurasi.
- `src/opname/primitives.ts:200-202` — `currentBusinessDate()` opname memakai `getFullYear()/getMonth()/getDate()` server-local OS. Sama: bukan UTC bug, tetapi melanggar prinsip satu authority business timezone.
- `src/client/screens/StockScreen.tsx:8-13` — default bulan/tahun kartu stok memakai `new Date()` browser-local. Ini bukan write authority dan tidak memakai UTC, tetapi default report operasional harus mengikuti business date server/location agar tidak bergantung timezone device kasir.

Nomor referensi historis adalah identifier immutable. Perbaikan hanya untuk generation masa depan; jangan rewrite nomor/periode dokumen historis.

### C. UTC yang sah dan jangan “diperbaiki”

Jangan menyapu semua kata `UTC` secara buta:

- `src/client/screens/customer/CreditEvaluationPanel.tsx:12-16` dan `src/customer-credit/service.ts:466` adalah arithmetic date-only pada tanggal bisnis yang sudah diberikan; UTC constructor di sini adalah representasi kalender yang sah.
- `src/receivables/opening-balance.ts:123-124`, `src/customer-credit/policy.ts:156-165`, `src/identity/approvals.ts:567-569`, `src/receivable-reminders/service.ts:115`, `src/client/screens/customer-evaluation-model.ts:21-29`, dan `src/client/screens/customer-hold-model.ts:21-29` memvalidasi `YYYY-MM-DD` eksplisit; itu bukan derivasi current date.
- `src/receivable-reminders/engine.ts:15` memakai `Date.UTC` untuk arithmetic hari pada date-only. Ini benar; bug BD-01 adalah memilih current date dari UTC, bukan arithmetic date-only itu sendiri.
- `src/receivable-reminders/engine.ts:31-55` adalah referensi implementasi yang sudah benar: `businessDateAndTime(instant, timezone)` memakai `Intl.DateTimeFormat(...).formatToParts` dan menormalkan hour `24`. Reuse pola ini; jangan membuat formatter ad-hoc kedua yang berbeda.
- `src/backup/retention-policy.ts:80,88-94`, `src/attachments/storage.ts:236-238`, dan `src/backup/attachment-artifact-restore.ts:437-439` adalah retensi/organisasi artefak backup atau attachment. Mereka bukan economic recognition. Klasifikasikan terpisah; jangan mengubah semantikanya dalam lane ini kecuali ada requirement produk eksplisit.
- `scripts/scale/benchmark-piutang-p1-3.ts:94-96`, `scripts/scale/rehearse-production-scale.ts:790-793`, dan `scripts/scale/seed-production-scale.ts:103-105` adalah arithmetic date-only pada tanggal yang sudah menjadi input/profile; berbeda dari dua titik scale scripts di bagian A yang memilih current date dari UTC.
- Fraud/anti-fraud memakai window UTC harian secara sengaja oleh desain/owner decision (`docs/design/anti-fraud-implementation-spec.md` sekitar baris 82 dan rule terkait). Jangan reclassify atau mengubah window fraud menjadi business timezone dalam lane ini.

## Target design yang harus diimplementasikan

### 1. Satu authority server-side untuk business date

Implementasikan satu modul authority, misalnya `src/lib/business-date.ts` untuk fungsi pure dan satu resolver DB-aware yang tipis. Nama file boleh disesuaikan dengan konvensi repo, tetapi tanggung jawab berikut wajib terpusat:

- `assertIanaTimezone(value)`: validasi timezone memakai `Intl.DateTimeFormat`; terima nama IANA/alias yang benar-benar diterima runtime, tolak string kosong, singkatan seperti `WIB`, offset mentah seperti `+07:00`, dan nilai non-string.
- `businessDateAt(instant, timezone)`: konversi instant ke `YYYY-MM-DD` dengan `Intl.DateTimeFormat(...).formatToParts`, termasuk normalisasi hour `24` seperti `src/receivable-reminders/engine.ts:31-55`.
- `businessTimeAt` atau parts helper bila reminder/scheduler membutuhkan jam lokal juga.
- `resolveBusinessTimezone(db, locationId?)`: lokasi override bila ada; fallback default instalasi; tidak pernah fallback diam-diam ke UTC atau timezone OS.
- `currentBusinessDate(db, locationId?, clock?)`: clock injectable untuk test; production default adalah server clock.
- helper period `MMYY`/`YYYYMMDD` harus dibangun dari business date yang sama, bukan dari UTC/OS date.

Resolver boleh men-cache formatter `Intl` per timezone, tetapi tidak boleh men-cache business date atau hasil config lintas request/transaction tanpa invalidasi; perubahan config dan midnight harus langsung terlihat oleh write berikutnya.

Semua write path ekonomis harus memakai authority ini. Tidak boleh ada `new Date().toISOString().slice(0, 10)` tersisa di `src/` untuk business date. Idealnya static regression test menolak pola itu di seluruh `src/` kecuali allowlist eksplisit yang benar-benar non-bisnis; target akhir lane ini adalah zero untuk seluruh `src/` karena CSV fallback juga ikut diperbaiki.

### 2. Konfigurasi timezone: default instalasi + override lokasi, tanpa schema migration baru

Keputusan desain lane ini: gunakan `auth_config` sebagai authority konfigurasi operasional, bukan kolom baru di `locations`. Alasannya: permukaan `auth_config` sudah audited, permissioned lewat `auth.config.manage`, sudah memakai seed default (`AUTH_CONFIG_DEFAULTS` di `src/identity/authorization.ts:13-28` dan `seedAuthConfigDefaults` di `src/identity/authorization.ts:183-193`), sudah memiliki strict validator whitelist di `src/identity/admin-service.ts:1556-1584`, dan endpoint `GET/PATCH /api/auth/config` sudah terdaftar di `src/server/http.ts:2931-2932`. Pendekatan ini menghindari schema migration pasca-final-905 hanya untuk konfigurasi.

Tambahkan dua key:

- `business.timezone`: string IANA default instalasi. Seed default wajib `'Asia/Jakarta'`.
- `business.timezone.locationOverrides`: object JSON mapping `"<locationId positive integer>"` ke timezone IANA, misalnya `{ "1": "Asia/Jakarta", "2": "Asia/Makassar" }`. Key `"0"` (pseudo-location in-transit), non-integer, lokasi yang tidak ada, dan timezone invalid harus ditolak. Nilai object adalah complete replacement map seperti config JSON lain; lokasi yang absent inherit default. Client/operator yang mengubah satu lokasi harus read-modify-write object lengkap agar audit before/after tetap jelas.

Implementasi harus:

- menambah defaults di `AUTH_CONFIG_DEFAULTS`/`seedAuthConfigDefaults` tanpa menimpa nilai yang sudah ada;
- menambah validator strict di `updateAuthConfig` (`src/identity/admin-service.ts`) dan memvalidasi existence lokasi terhadap DB;
- memakai endpoint/permission yang sudah ada `GET/PATCH /api/auth/config` + `auth.config.manage`; perubahan tetap diaudit seperti config lain. Dedicated admin UI baru tidak wajib dalam lane ini karena tidak ada config UI generik yang sudah ada; API audited adalah permukaan konfigurasi resmi minimal;
- treat missing key sebagai default instalasi `'Asia/Jakarta'` agar domain tests/seed lama tetap deterministic, tetapi fail closed bila key ada dan nilainya korup/manual-edit invalid: jangan silently memakai UTC;
- mendokumentasikan bahwa `receivable_reminder_configs.timezone` tetap timezone khusus reminder/send schedule yang sudah benar dan bukan authority global operational business date; kolom/default ini dibuat di `src/db/schema.ts:412-416`. Jangan memigrasikan atau mengubah semantic reminder di lane ini; bila owner ingin unifikasi total, itu lane lanjutan.

### 3. Aturan lokasi untuk write/read path

Tentukan lokasi business date berdasarkan lokasi ekonomi operasi, bukan lokasi invoice asal secara otomatis:

- Sale/credit sale: lokasi sale (`sale_documents.location_id` / input operasi).
- Payment piutang: lokasi collection (`receivable_payment_documents.location_id`). Piutang boleh berasal dari invoice lokasi lain; `origin_location_id` tetap untuk attribution/aging, tetapi tanggal diterima adalah tanggal business pada lokasi kasir/backoffice yang menerima uang.
- Reversal payment: lokasi reversal/collection document baru, bukan otomatis lokasi invoice asal.
- Inventory purchase/adjustment/opname: lokasi dokumen.
- Inventory transfer: lokasi asal/initiating transfer (`fromLocationId`) kecuali spec tertulis mengatakan event recognition memakai lokasi tujuan.
- Drawer variance/settlement drawer: lokasi cash session.
- Settlement evidence channel/custody: lokasi input settlement bila ada; bila tidak ada lokasi, fallback default instalasi. Tanggal dokumen berasal dari `settledAt`, bukan server “now”.
- Manual/operational journal backdate guard: gunakan business location context yang diberikan caller; bila tidak ada (company-wide/backoffice unbound), gunakan default instalasi. Jangan memakai timezone browser/client.
- Document reference period (`MMYY` movement/retur, `YYYYMMDD` opname) memakai effective timezone dari `locationId` yang dipakai generator nomor dokumen. Nomor historis tidak berubah; rollover nomor baru mengikuti business date lokasi dokumen.
- Read model/report yang difilter ke satu lokasi memakai effective timezone lokasi itu. Report company-wide multi-timezone memakai default instalasi supaya `asOf` deterministic; dokumentasikan aturan ini.

`document_date` tetap tanggal ekonomi; `posted_at`/`recorded_at` tetap timestamp server immutable sesuai spec (`docs/specs/2026-12-03-accounting-core.md:86-89`, `docs/specs/2026-12-02-piutang-pelanggan-kredit.md:207,301`). Jangan mencampur keduanya.

### 4. Client tidak menjadi authority

Server tetap authority untuk semua write. Client hanya membutuhkan default tampilan/input yang konsisten:

- expose snapshot business time di `/api/bootstrap` (handler saat ini `src/server/http.ts:1283-1309`) dengan kontrak minimal yang stabil, misalnya `businessTime: { generatedAt, defaultTimezone, locations: [{ locationId, timezoneOverride, effectiveTimezone, businessDate }] }`; `timezoneOverride=null` berarti inherit default. Field ini snapshot display/default, bukan write authority;
- extend `Bootstrap`/client types dan teruskan data ini ke screens yang membutuhkan;
- `AccountingScreen`, `CreditEvaluationPanel`, dan default bulan/tahun `StockScreen` tidak boleh menghitung tanggal/periode dari clock browser sendiri. Mereka memakai snapshot server untuk default awal. Bila lokasi aktif berubah, gunakan business date lokasi baru. Server tetap menghitung ulang saat write sehingga snapshot yang basi setelah midnight tidak dapat mengubah fakta ekonomi;
- bila implementasi menemukan screen dapat membiarkan field kosong dan server-default yang lebih akurat, itu boleh dipilih untuk write-critical form, tetapi error/UX harus jelas dan test browser/client harus membuktikan tidak ada fallback browser-UTC.

## Strategi data historis

Pisahkan tegas antara forward fix dan historical repair. Jangan ada silent rewrite.

1. Forward fix terlebih dahulu. Semua write baru harus benar sebelum analyzer/repair dipercaya.
2. Implementasikan analyzer read-only/dry-run yang dapat dijalankan pada copy/backup database, bukan langsung pada produksi. Output minimal: total rows scanned, rows deterministic-mismatch, rows ambiguous, rows already-correct, breakdown per source type/location/month, contoh evidence, hash input/config, dan hash report.
3. Klasifikasi evidence:
   - **Deterministic/system-generated**: tanggal dapat direcompute dari timestamp immutable source (`created_at`, `posted_at`, `settledAt` bila itu memang economic timestamp) dan tidak ada indikasi input user eksplisit. Contoh kuat: sale journal dari sale `created_at`; inventory journal dari movement `created_at`; settlement evidence dari `settledAt`.
   - **Ambiguous/user-asserted**: terutama `receivable_payment_documents.received_at`, karena field ini boleh user-supplied/backdated menurut spec. Database saat ini tidak menyimpan apakah nilai awalnya default sistem atau assertion user. Karena itu jangan pernah auto-shift semua payment piutang.
   - **Explicit economic/manual**: opening balance, manual/corrective journals, dan dokumen yang memang membawa tanggal ekonomi input user harus dibiarkan kecuali owner memberi instruction per kasus.
   - **Reference numbers/periods**: identifier historis immutable; jangan rewrite.
4. Policy default yang aman: preserve historical rows apa adanya, forward-only correction, dan lampirkan dry-run impact report kepada owner. Ini adalah default bila tidak ada owner decision tertulis yang lebih agresif.
5. Jika owner meminta koreksi untuk deterministic rows, jangan update immutable journal/source rows secara diam-diam. Lane ini hanya boleh menyiapkan desain/mekanisme; eksekusi produksi tetap runbook/owner-gated. Mekanisme koreksi harus memenuhi prinsip:
   - audit/evidence lengkap sebelum-sesudah;
   - untuk repair historis, gunakan migration-only reclass/correction pair yang diaudit: sisi pembalik menetralkan jurnal pada tanggal salah yang asli, sisi koreksi mengakui amount yang sama pada tanggal business yang benar; jangan memakai tanggal migration day untuk keduanya karena itu memindahkan saldo ke periode migrasi. Ini berbeda dari reversal operasional baru, yang memang harus memakai business date saat reversal terjadi;
   - jangan mengubah amount/account/dimension;
   - idempotent, batch-oriented, resumable, dengan progress/report hash;
   - ambiguous payment `receivedAt` tetap excluded kecuali owner menyetujui kasus per kasus;
   - backup protected + restore drill terbaru menjadi precondition eksekusi, bukan hanya precondition implementasi.
6. Bila owner memutuskan forward-only, analyzer tetap berguna sebagai impact assessment dan bukti mengapa histori tidak ditulis ulang. Dokumentasikan keputusan di docs/ADR/runbook sesuai pola repo.

## Edge risk yang wajib dicakup

- Window kegagalan utama `Asia/Jakarta`: `2026-12-06T16:59:59.999Z` masih `2026-12-06`, tetapi `2026-12-06T17:00:00.000Z` sudah `2026-12-07`. Boundary ini harus menjadi test utama.
- Indonesia tidak memakai DST, jadi tidak ada transisi DST WIB/WITA/WIT; jangan membuat test DST palsu untuk zona Indonesia. Tetapi jangan hardcode `+7`: Indonesia memiliki `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA), dan `Asia/Jayapura` (WIT). Test boundary untuk ketiganya.
- IANA validation harus menolak `WIB` sebagai singkatan, sejalan dengan perilaku/test reminder yang sudah ada.
- Midnight operasional: snapshot bootstrap dapat basi; write authority server tidak boleh bergantung padanya.
- Multi-location lintas zona: payment collection lintas lokasi memakai lokasi collection; report multi-location memakai default instalasi; jangan mencampur origin attribution dengan zona waktu penerimaan.
- Offline/clock server salah: lane ini tidak menyelesaikan akurasi jam OS/NTP. Dokumentasikan bahwa authority adalah instant server + timezone konfigurasi; bila jam server salah, business date ikut salah. Jangan mencoba mengambil waktu dari browser kasir.
- Idempotency replay: `documentDate` yang sudah tersimpan harus dipakai dalam hash/replay seperti sekarang; jangan membuat replay idempotency lama konflik hanya karena resolver berubah.
- Backdating fraud control: mengubah “today” dari UTC ke business timezone dapat memperluas/menggeser window yang dianggap future/backdate. Itu memang tujuan fix, tetapi test harus membuktikan policy `piutang.payment.futureDateToleranceDays` dan evidence backdate tidak melemah.
- `journal-service` reversal/correction sekarang tidak menerima document date eksplisit. Jangan mengubah migration-history correction semantics tanpa approval path dan test hash/idempotency.

## Test plan wajib

TDD red-green-refactor. Tambahkan/ubah test sebelum implementasi; jangan hanya memperbarui test lama agar hijau.

1. Pure helper tests:
   - boundary `Asia/Jakarta` di atas;
   - boundary `Asia/Makassar` flip pada `16:00Z` dan `Asia/Jayapura` pada `15:00Z`;
   - normalisasi hour `24` mengikuti implementasi reminder;
   - invalid timezone/`WIB`/offset mentah ditolak;
   - clock injection deterministic.
2. Config/resolver tests:
   - defaults terseed idempotently;
   - missing key memakai default instalasi deterministic, sedangkan key invalid fail closed;
   - global default fallback;
   - override lokasi valid menang atas default;
   - override location `0`, unknown location, non-integer key, dan timezone invalid ditolak;
   - audit config change tetap tercatat.
3. Regression BD-01 end-to-end/service tests pada fixed instant `2026-12-06T17:30:00.000Z`:
   - sale journal `documentDate='2026-12-07'`;
   - credit-sale `transactionDate`/receivable `document_date` memakai `2026-12-07` dan due date bergeser konsisten;
   - payment piutang default `received_at='2026-12-07'`;
   - explicit `receivedAt='2026-12-07'` tidak lagi ditolak future pada instant itu;
   - backdate-day calculation memakai business date lokasi collection.
4. Accounting/inventory coverage:
   - journal reversal/correction default business date;
   - operational backdate guard memakai business date;
   - purchase/transfer/adjustment/inventory reversal/opname journals memakai lokasi yang benar;
   - drawer variance/supersede dan settlement evidence memakai tanggal yang benar; khusus settlement buktikan derivasi dari `settledAt`.
5. Sales returns/reference coverage:
   - return/reversal/claim journal date;
   - `MMYY` retur dan movement refs flip pada midnight business timezone, bukan UTC/OS;
   - opname document date/period tidak bergantung timezone OS.
6. Route/read/client coverage:
   - receivables open-items/export dan customer-credit default `asOf` business date;
   - clearing aging default `asOf` business date;
   - bootstrap shape/type termasuk business time;
   - client unit tests membuktikan AccountingScreen/CreditEvaluationPanel/StockScreen memakai snapshot server, bukan browser UTC atau browser-local date;
   - browser QA bila tersedia: juxtaposition UTC vs Jakarta yang sekarang ada di `tests/browser-qa/run.ts:605-607` harus berubah menjadi expectation server-business-date.
7. Historical analyzer tests:
   - fixture deterministic mismatch terklasifikasi deterministic;
   - payment piutang tanpa provenance terklasifikasi ambiguous dan tidak auto-repairable;
   - report idempotent/hash-stable pada input yang sama;
   - dry-run tidak menulis business tables.
8. Static guard regression: test/grep scanner menolak `new Date().toISOString().slice(0, 10)` di `src/` sebagai business-date regression. Jika harus ada exception non-bisnis, exception harus line-scoped dan berjustifikasi; target lane ini zero.
9. Existing suite yang membangun “today”/periode current lewat UTC harus diperbaiki menjadi fixed clock/business-date helper, bukan dihapus. Titik current-date yang diketahui: `tests/mutation-rate-limit.test.ts:166`, `tests/receivables-payment-api.test.ts:28,42`, `tests/receivables-exposure.test.ts:95`, `tests/receivables-sale-credit.test.ts:334`, `tests/receivables-sale-api.test.ts:86`, dan `tests/read-models.test.ts:43,65`. Jangan menyentuh arithmetic date-only yang sudah fixture-driven hanya karena memakai `Date.UTC` (contoh pola fixture di `tests/accounting-read-models.test.ts:175-179`).

## Urutan eksekusi

1. Verifikasi ulang inventory di HEAD aktual dan baca BD-01. Tulis failing pure-helper/config tests terlebih dahulu.
2. Implementasikan pure business-date helper + resolver config; jangan ubah caller dulu. Jalankan focused tests.
3. Tambahkan config defaults/validation/audit dan bootstrap exposure + client types. Fokus pada test config/API/client model.
4. Migrasikan write path sales/piutang (`sale-posting`, `payments`, `receivable-service`) dengan fixed-clock regression BD-01. Jangan batch dengan modul lain sebelum focused tests hijau.
5. Migrasikan journal core (`journal-service`) dan inventory posting dengan context lokasi eksplisit; pastikan idempotency hash/replay tetap kompatibel.
6. Migrasikan drawer/custody/sales-returns/opname/reference-period paths.
7. Migrasikan route/read defaults dan client defaults; terakhir CSV filename fallback.
8. Implementasikan analyzer historical dry-run pada copy database, beserta tests dan dokumentasi output.
9. Update docs operasional/spec bila semantic config/report multi-location perlu dicatat. Jangan mengubah spec fraud UTC.
10. Jalankan focused tests setiap batch, lalu `npm run verify` penuh. Perbaiki root cause semua failure; jangan menurunkan assertion.

## Scope/kepemilikan file

Boleh disentuh sesuai kebutuhan implementasi masa depan:

- business-date helper/resolver baru;
- `src/identity/authorization.ts`, `src/identity/admin-service.ts`, config API/bootstrap client plumbing;
- file inventory defect di bagian A/B, termasuk dua scale/rehearsal scripts yang memang memakai business date;
- tests, docs/ops/ADR terkait.

Jangan sentuh/ubah semantic berikut dalam lane ini:

- anti-fraud UTC daily windows;
- backup/attachment retention artifact date layout, kecuali hanya dokumentasi classification;
- exact-money authority/types minor units;
- schema migration exact-money 901-905 atau static baseline, kecuali implementasi benar-benar menuntut perubahan dan Patrick menyetujui; desain preferred lane ini tidak membutuhkan schema migration karena config memakai `auth_config`.

## Risiko dan dependency

Risiko: HIGH. Ini mengubah economic recognition date POS, piutang, accounting, inventory, retur, drawer, report, dan nomor dokumen. Risiko terbesar adalah freeze/idempotency replay, multi-location attribution, dan historical repair yang salah. Mitigasi: helper tunggal, clock injection, perubahan batch kecil, zero silent rewrite, analyzer dry-run, owner gate untuk histori.

Dependency: produksi exact-money final; lane 01-07 selesai/dijadwalkan eksplisit; tidak bergantung pada perubahan schema baru dalam desain preferred.

OUTPUT: commit berisi implementation fix, tests red-green, analyzer/dry-run artifact code + documentation, docs config/historical policy, dan ringkasan verification exact di laporan lane. Jangan push.
