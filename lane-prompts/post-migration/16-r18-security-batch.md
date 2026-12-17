# Lane 16 — Security Batch Temuan Adversarial Round 18

Kamu adalah lane implementasi `post-migration-16-r18-security-batch` untuk repo `kasir-sendiri`. Tugasmu memperbaiki tiga temuan implementation dari `docs/reviews/adversarial-round18-2026-12.md`: aggregate overflow piutang (R18-01), continuity session pada device-secret rotation (R18-02), dan Unicode/double-BOM CSV ambiguity (R18-03). Baca `AGENTS.md`; wajib TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push tanpa instruksi eksplisit owner.

Grounding ini diverifikasi pada HEAD `8b3e52c2cdb80a75fe4bf5672e576d0363ed9afb` (`origin/main` saat prompt ditulis). Nomor baris adalah anchor nyata, bukan kontrak immutable; verifikasi ulang `file:line` saat implementation mulai.

## 1. Precondition keras

1. Lane ini hanya berjalan setelah freeze implementation post-migration dibuka eksplisit oleh Patrick. Bila freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Migrasi produksi exact-money sudah final: schema `905`, EM-9 active, EM-10 retired, startup operational lulus, backup protected final dibuat/diverifikasi.
3. Baca minimal sebelum coding: `docs/reviews/adversarial-round18-2026-12.md`, `tests/adversarial-round18-probe.test.ts`, `docs/reviews/adversarial-round17-2026-12.md`, serta prompt/output lane `09-input-validation-hardening` dan `13-edge-adversarial-batch` bila ada.
4. Lane 13 prerequisite khusus untuk CSV primitive. Lane 13 sudah merancang shared CSV helper dan fix whitespace-prefixed formula R17-04. Lane 16 hanya delta BOM; jangan membuat implementasi CSV paralel. Jika lane 13 belum merged/aktif di branch kerja, stop hanya untuk Task 3/CSV dan minta sequencing; Task 1-2 tetap dapat berjalan karena independent.
5. Lane 13 juga merancang central journal int64 validation untuk R17-01. Lane 16 boleh bergantung pada defense-in-depth itu, tetapi tetap wajib menambah domain guard piutang karena R18-01 adalah failure-ordering/domain-boundary bug.
6. Tidak ada dependency baru. Jangan mengubah artifact/hash evidence migrasi historis, migration report chain, trust anchor, backup/restore semantics, atau runbook sealed.
7. Positive controls round 18 yang sudah PASS — fraud review race, print/report HTML escaping, cross-endpoint idempotency conflict — jangan diaudit ulang dan jangan diubah kecuali regression langsung akibat fix batch ini.

## 2. Matriks dedup lane 09/13

| Temuan R18 | Cakupan lane sebelumnya | Keputusan scope lane 16 |
|---|---|---|
| R18-01 aggregate overflow piutang | Lane 13/R17-01 mencakup int64 sales-return dan central journal validation; lane 09 tidak mencakup piutang | Masuk lane 16 sebagai guard khusus receivable payment/allocation. Reuse `src/lib/sqlite-bigint.ts`; jangan menduplikasi central journal fix lane 13. |
| R18-02 device-secret rotation/session continuity | Tidak tercakup lane 09/13. Round 16/17 hanya positive control session fixation/logout/user auth-version | Masuk lane 16. Default desain: first-class transactional rotation. Owner dapat menolak API ini sebelum implementation, tetapi jangan mengambil keputusan itu diam-diam. |
| R18-03 Unicode BOM/double-BOM CSV | Lane 13/R17-04 mencakup formula setelah leading whitespace/control/invisible dan shared helper | Hanya delta eksplisit U+FEFF/double-BOM. Bangun di atas helper lane 13. |

## 3. Invariant global

- Money/qty tetap exact decimal/bigint. Tidak ada floating-point baru, silent clamp, modulo, truncation, atau konversi ke `number` untuk uang.
- SQLite signed int64 adalah hard persistence boundary minimum. Lane ini tidak menetapkan ceiling bisnis baru seperti maksimum rupiah per dokumen.
- Error domain harus deterministic dan terjadi sedini mungkin pada boundary yang memiliki semantics bisnis. Error SQLite binding seperti `BigInt value is too large to bind` tidak boleh menjadi deteksi pertama input invalid.
- Session token dan device secret bersama-sama adalah possession boundary. Rotasi secret yang sah harus memutus continuity session lama pada device yang sama.
- Plaintext device secret tidak boleh disimpan, ditulis ke audit/log/response body, atau masuk correlation/idempotency key. Untuk rotation, plaintext hanya ada sementara di memory service/handler dan dikirim ke browser sebagai HttpOnly `Set-Cookie`.
- CSV escaping adalah representational export control. Ia tidak rewrite master data, tetapi boleh menambah quote/apostrophe agar bytes file tidak ambigu dan spreadsheet tidak mengeksekusi text sebagai formula.
- Immutable journal/payment/session/audit history tidak di-rewrite. Fix berlaku untuk write/rotation/export baru.

## 4. R18-01 — aggregate overflow piutang ditolak di domain boundary

Evidence: `docs/reviews/adversarial-round18-2026-12.md` R18-01; probe `tests/adversarial-round18-probe.test.ts:220-262`.

Titik kode nyata HEAD:

- `src/receivables/types.ts:12-27` — `parseReceivableMoneyMinor()` memvalidasi scalar money terhadap signed SQLite int64.
- `src/receivables/allocation.ts:58-60` — `sum()` menjumlah `MoneyMinor` arbitrary precision tanpa aggregate range check.
- `src/receivables/allocation.ts:103-107` — repeated allocation per invoice dijumlahkan ke `existing.total` tanpa check.
- `src/receivables/allocation.ts:114-122` — `totalTenderedMinor`, `cashChangeMinor`, `netTenderedMinor`, `totalAllocatedMinor` dibentuk tanpa validasi int64 aggregate.
- `src/receivables/receivable-service.ts:118-120` — service `assertMinor()` raw bigint tidak memeriksa signed int64 scalar.
- `src/receivables/receivable-service.ts:172-175` — `totalChange` dihitung saat normalize tanpa range check.
- `src/receivables/receivable-service.ts:305-310` — approval payload backdate menjumlah allocation langsung.
- `src/receivables/receivable-service.ts:381` — backdate policy memakai reduction allocation sebelum `calculatePaymentTotals()`; overflow dapat memengaruhi policy semantics lebih dulu.
- `src/receivables/receivable-service.ts:409-425` — service memanggil `calculatePaymentTotals()` di dalam posting transaction.
- `src/receivables/receivable-service.ts:521-523` — aggregate disimpan sebagai bigint binding pada payment document.
- `src/receivables/payment-journal.ts:68-72` — accumulator `cashGrossMinor`, `totalChangeMinor`, `totalAllocationMinor`, `nonCashGrossMinor` tanpa range check.
- `src/receivables/payment-journal.ts:83-90`, `src/receivables/payment-journal.ts:104`, `src/receivables/payment-journal.ts:124`, `src/receivables/payment-journal.ts:139-141` — arithmetic accumulator/cash-net/net-tender sebelum invariant balance.
- `src/accounting/journal-service.ts:182-210` — central validation menjumlah debit/credit tetapi pada HEAD belum menolak line/aggregate int64; lane 13 merancang hardening ini.
- `src/accounting/journal-service.ts:213-249` — failure aktual probe terjadi saat insert/bind journal lines.
- `src/lib/sqlite-bigint.ts:1-15` — `SQLITE_INT64_*` dan `assertSqliteInt64Range()` sudah tersedia; reuse, jangan duplikat constant.

Desain fix:

1. Tambahkan helper domain kecil di `src/receivables/allocation.ts` atau modul receivables shared: checked addition/sum untuk `MoneyMinor`/bigint yang memakai `assertSqliteInt64Range()`. Error harus domain/deterministic, misalnya `<label> exceeds sqlite int64 range`, bukan error storage.
2. Perkuat `calculatePaymentTotals()`:
   - scalar tetap melalui `parseReceivableMoneyMinor()`;
   - repeated allocation `existing.total` dicek setelah setiap addition;
   - `totalTenderedMinor`, `cashChangeMinor`, `netTenderedMinor`, dan `totalAllocatedMinor` dicek signed int64 sebelum invariant balance dan sebelum return;
   - semantics zero/positive/over-allocation existing tidak berubah.
3. Perkuat `deriveOutstanding()` secukupnya karena memakai accumulator money yang sama: payment/reversal/cancellation aggregate tidak boleh membentuk nilai yang tidak dapat disimpan SQLite. Jangan mengubah semantics status `open/partial/paid/cancelled`.
4. Perkuat service normalization di `receivable-service.ts`:
   - `assertMinor()` menolak scalar bigint di luar int64;
   - total change dan total allocation yang dipakai backdate policy dihitung dengan checked addition sebelum `evaluateActionPolicy()`;
   - `buildBackdateApprovalPayload()` memakai checked total yang sama/helper bersama, bukan reduction mentah.
5. Perkuat `buildReceivablePaymentJournalLines()` defense-in-depth:
   - `assertMinor()` menolak scalar di luar int64;
   - semua accumulator positive memakai checked addition, termasuk aggregate per-custody/channel yang dipakai untuk settlement journal;
   - `cashNetMinor` dan `netTenderMinor` divalidasi sebelum line/invariant final;
   - negative cash-net tetap boleh direpresentasikan sebagai credit sesuai semantics existing, tetapi magnitude-nya harus int64.
6. Setelah central journal hardening lane 13 ada, pertahankan sebagai defense terakhir. Central guard tidak cukup karena policy/backdate/approval payload terjadi sebelum journal insert.
7. Nilai aggregate tepat `2^63 - 1` yang invariant valid tetap representable pada pure boundary test; nilai `2^63` harus ditolak. Tidak ada business ceiling baru.

Test plan wajib:

- Unit `tests/receivables-allocation.test.ts`: dua tender/allocation masing-masing `2^62` error domain range; aggregate tepat `2^63 - 1` valid bila fixture invariant dapat dibangun; repeated allocation intermediate overflow ditolak; positive control existing tetap pass.
- Unit journal builder: scalar `2^63` dan aggregate multi-line `2^63` ditolak deterministic.
- Service integration: fixture dua invoice `2^62` gagal dengan error domain, bukan `/too large to bind/`; tidak ada payment document, tender, allocation, journal, audit success, atau idempotency success state.
- Backdated input overflow ditolak sebelum policy/approval consume; approval fixture tidak consumed.
- Regression positive: pembayaran piutang normal multi-tender/multi-invoice, idempotency replay, dan reversal tetap pass.

## 5. R18-02 — device-secret rotation memutus session continuity

Evidence: `docs/reviews/adversarial-round18-2026-12.md` R18-02; probe `tests/adversarial-round18-probe.test.ts:264-283`.

Titik kode nyata HEAD:

- `src/db/schema.ts:276-287` — `auth_devices` hanya menyimpan `secret_hash` plus status/revocation metadata; tidak ada rotation metadata/version.
- `src/db/schema.ts:301-316` — `auth_sessions` terikat `device_id`, `token_hash`, expiry/revocation, dan user `auth_version`; tidak ada device-secret epoch.
- `src/identity/device-service.ts:179-249` — enrollment membuat device baru dan secret random; tidak ada rotation API.
- `src/identity/device-service.ts:251-296` — `revokeDevice()` pola atomik yang benar: update device dan revoke semua session device dalam satu immediate transaction, lalu audit.
- `src/identity/session-service.ts:168-180` — login resolve device aktif berdasarkan hash secret saat ini.
- `src/identity/session-service.ts:253-289` — session baru memakai token random server-generated.
- `src/identity/session-service.ts:440-466` — session lookup join `token_hash` dengan `d.secret_hash` saat ini; karena itu token pre-rotation ikut valid bila hash diganti tanpa revoke.
- `src/identity/session-service.ts:469-477` — revoked/expired/auth-version validation; revocation adalah mekanisme existing yang tepat.
- `src/identity/session-service.ts:591-611` dan `src/identity/session-service.ts:638-656` — pola rotation session/user-credential existing sebagai referensi transaction semantics.
- `src/server/http.ts:1129-1140` dan `src/server/http.ts:2928-2930` — pola HTTP admin revoke device, capability `auth.device.manage`, CSRF mutation, location selector.
- `src/client/admin-api.ts:129-139` serta `src/client/screens/admin/DevicesScreen.tsx:137-155` dan `src/client/screens/admin/DevicesScreen.tsx:281-298` — pola client/admin untuk aksi device berisiko; `src/client/screens/admin/DevicesScreen.tsx:100-112` pola copy-once untuk enrollment code, berbeda dari device secret yang di-install sebagai cookie.

Desain fix default: implementasikan first-class transactional rotation **untuk device yang sedang dipakai actor**, lalu dokumentasikan revoke+reenroll sebagai satu-satunya remediation supported untuk device lain, device hilang, atau response rotation yang hilang. Batasan current-device ini bukan pengurangan security invariant; ia mengikuti delivery model nyata di HEAD. Device secret tidak pernah dimasukkan operator manual: enrollment/consume menginstallnya sebagai HttpOnly cookie (`src/server/http.ts:833-859`, `src/server/http.ts:378-380`). Rotasi arbitrary-device yang mengembalikan plaintext ke admin tidak punya mekanisme install yang aman/usable dan akan menambah permukaan secret-copy. Karena itu jangan memilih desain tersebut.

Untuk menjaga risiko schema/continuity, v1 tidak menambah schema column `device_secret_version`. Atomic revocation adalah invariant minimum dan cukup pada model existing. Audit event menjadi metadata durable non-secret. Schema epoch/version hanya boleh ditambahkan lewat owner decision/schema-evolution lane terpisah.

Rancangan service/API:

1. Tambahkan `rotateDeviceSecret(db, actor, deviceId, presentedDeviceSecret, reason?, networkContext?)` di `src/identity/device-service.ts`:
   - device harus ada, active, dan `deviceId` harus sama dengan `actor.deviceId`; rotation device lain ditolak deterministic dengan pesan yang mengarahkan revoke+reenroll;
   - capability `auth.device.manage` pada `location_id` device. Permission ini sudah remote-restricted dan sudah dapat membuat enrollment/device secret baru, jadi rotation tidak menambah privilege class baru; jangan membuat permission baru kecuali owner meminta separation;
   - `reason` optional/required mengikuti UX, max 500 dan charset validation memakai primitive lane 09 bila tersedia;
   - generate `randomBytes(32).toString('base64url')`; simpan hanya SHA-256 hex;
   - dalam satu `withImmediateTransaction()`: baca ulang device aktif/hash lama, buktikan hash itu masih sama dengan `sha256Hex(presentedDeviceSecret)`, update `secret_hash` dengan predicate id+status/hash lama sebagai CAS defense, revoke semua session device yang `revoked_at IS NULL` dengan reason `device-secret-rotated`, lalu audit `auth.device.secret_rotated` berisi rotation/correlation id, device id/type/location, `sessionRevokedCount`, actor, waktu, reason;
   - return plaintext secret baru hanya ke caller service agar HTTP dapat menaruhnya di `Set-Cookie`; jangan serialize ke response body, audit, log, correlation key, atau idempotency key. Audit failure harus rollback hash update dan revocation;
   - rotation tidak idempotent sebagai business effect. Bila response/cookie hilang setelah commit, secret baru tidak dapat dipulihkan; remediation adalah revoke+reenroll. UI harus menjelaskan ini sebelum confirm.
2. `resolveSession()` tidak perlu diubah untuk v1 karena sudah menolak row `revoked_at` non-null. Jangan mengubah user `auth_version`; rotation device bukan credential user change.
3. Tambahkan endpoint `POST /api/auth/devices/:id/rotate-secret`: auth required, CSRF wajib, capability sama, location selector mengikuti revoke, dan route harus didaftarkan pada inventory permission route (`src/identity/permission-registry.ts:343-345`) agar fail-closed enforcement/inventory tetap konsisten. Body hanya optional `reason`; unknown fields ditolak. Response `200` berisi metadata non-secret `deviceId`, `rotatedAt`, `sessionRevokedCount`; cookies berisi `expiredSessionCookie()` plus `deviceCookie(newSecret)`. Jangan mengembalikan plaintext/hash pada body atau error.
4. Tambahkan `auth.device.secret_rotated` ke AF-04 sensitive action inventory di `src/fraud/scanner.ts:481-485` agar sensitive-audit detection tidak buta terhadap rotation. Ini bukan scope creep: event baru adalah sensitive auth transition yang setara enrollment/revoke.
5. Client/API/UI minimal:
   - action rotation terpisah dari revoke dan hanya enabled untuk active device yang sama dengan `me.deviceId`; untuk device lain tampilkan guidance bahwa revoke+reenroll adalah satu-satunya remediation supported;
   - konfirmasi eksplisit bahwa semua sesi perangkat logout, browser saat ini menerima secret baru sebagai HttpOnly cookie, dan kehilangan response berarti perangkat harus revoke+reenroll;
   - tidak ada plaintext secret copy-once di UI, jangan persist secret ke localStorage/sessionStorage/URL/query/log telemetry;
   - rotation device yang sedang dipakai boleh sukses, tetapi session current ikut mati; jangan membuat exception. Setelah response sukses client boleh menampilkan notice non-secret lalu kembali ke login.
6. Dokumentasikan bahwa direct SQL update `auth_devices.secret_hash` bukan remediation supported. Satu-satunya rotation in-place supported adalah service/API current-device baru; revocation+enrollment replacement adalah supported path untuk device lain. Jangan membuat trigger yang pura-pura dapat membedakan service vs direct SQL; SQLite tidak punya execution identity yang dapat dipercaya untuk itu.

Test plan wajib:

- Service: login pada device, rotate, lalu `resolveSession(oldToken, oldSecret)` dan `resolveSession(oldToken, newSecret)` sama-sama `/invalid session/`; `sessionId` lama mati; hash lama tidak resolve, hash baru dapat dipakai login baru.
- Semua sessions device itu dicabut dengan reason `device-secret-rotated`; sessions device lain tidak terpengaruh; `auth_version` user tidak berubah.
- Rotation untuk device selain `actor.deviceId`, device revoked/missing, presented secret stale, dan actor tanpa capability/scope ditolak tanpa write.
- Audit success memuat metadata non-secret dan tidak mengandung plaintext/hash secret; audit failure rollback hash update dan revocation atomik.
- HTTP: auth/CSRF/capability wajib; unknown fields ditolak; response body tidak memuat plaintext/hash; response cookies berisi expired session cookie plus new device cookie; request berikutnya dengan cookie/token lama `401`, dan login baru memakai cookie device baru sukses.
- Permission registry/http inventory memetakan route baru ke `auth.device.manage`; remote restriction tetap berlaku.
- AF-04 scanner memperlakukan success `auth.device.secret_rotated` sebagai sensitive action tanpa membuka plaintext/hash.
- Client: action non-current device disabled/diarahkan ke revoke+reenroll; tidak ada plaintext dipersist; confirmation/notice accessible.
- Regression positive: enrollment baru, replacement-device safety round 16/17, revoke idempotency/atomicity, logout handover, throttling, dan user credential session rotation tetap pass.

## 6. R18-03 — U+FEFF/double-BOM CSV tidak ambigu

Evidence: `docs/reviews/adversarial-round18-2026-12.md` R18-03; probe `tests/adversarial-round18-probe.test.ts:285-296`.

Titik kode nyata HEAD:

- `src/server/report-csv.ts:6-12` — server `csvCell()` hanya mengecek byte pertama `=`, `+`, `-`, `@` dan hanya quote untuk `",\n\r`.
- `src/server/report-csv.ts:14-20` — `csvText()` membangun rows; `csvBinary()` selalu prefix UTF-8 BOM structural.
- `src/server/report-csv.ts:90-92` — server export memakai `csvDownload()`.
- `src/client/screens/admin/accounting-model.ts:121-130` — client fallback menduplikasi `csvCell()` yang sama.
- `src/client/screens/admin/AccountingScreen.tsx:318-320` — client fallback menambahkan `String.fromCharCode(0xfeff)` di depan CSV.
- `tests/adversarial-round17-probe.test.ts:239-253` — whitespace-prefixed formula baseline yang menjadi scope lane 13.
- `lane-prompts/post-migration/13-edge-adversarial-batch.md` bagian EA-06/R17-04 — prerequisite shared helper.

Desain fix delta di atas lane 13:

1. Kerjakan di shared helper output lane 13, misalnya path target baru `src/lib/csv-text.ts` bila lane 13 memilih nama itu; path ini adalah target masa depan, bukan evidence HEAD. Jangan membuat helper kedua. Server wrapper tetap boleh menangani BOM/Buffer; client memakai pure helper yang sama.
2. Formula detection eksplisit mencakup U+FEFF, bukan bergantung pada kebetulan semantics `\s` JavaScript. Prefix yang di-skip untuk detection minimal: `\p{Cc}`, `\p{Cf}` termasuk U+FEFF/bidi/invisible controls, `\p{Zs}`, ASCII whitespace, U+2028/U+2029. Detection tidak mengubah data asli.
3. Bila karakter pertama setelah prefix itu `=`, `+`, `-`, atau `@`, prefix apostrophe pada cell asli (`'${originalText}`), lalu quote escaping normal. Keputusan eksplisit: numeric exception hanya berlaku untuk numeric murni tanpa prefix whitespace/invisible sama sekali (misalnya `-123`); input berprefix lalu terlihat numeric (misalnya `\uFEFF-123` atau `  -123`) harus dinetralkan conservatively karena spreadsheet/parser dapat memperlakukan prefix berbeda.
4. Structural double-BOM:
   - setiap cell yang dimulai U+FEFF selalu di-quote, walaupun tidak mengandung comma/quote/newline dan bukan formula;
   - bila cell berbahaya, apostrophe lebih dulu sehingga byte setelah BOM structural writer adalah apostrophe, bukan BOM user-controlled;
   - bila cell benign `\uFEFFcustomer`, output quoted (`"<U+FEFF>customer"`) sehingga enam byte pertama file bukan double-BOM tetapi BOM structural + quote; data U+FEFF tetap ada di dalam quoted cell.
   Menerapkan quote pada semua leading-U+FEFF cells, bukan hanya cell pertama file, adalah konservatif dan menjaga invariant sederhana.
5. Server `csvBinary()` dan client fallback tetap menulis tepat satu UTF-8 BOM structural; jangan menghapus BOM karena kompatibilitas Excel sudah diuji.
6. Pertahankan comma/quote/CRLF escaping dan filename validation. Jangan mengubah authoritative server export paths atau membuat export baru. Jangan normalize master data.

Test plan wajib:

- Unit shared/server CSV byte-level: `\uFEFF=cmd|'/C calc'!A0` dinetralkan; prefix campuran `\uFEFF\t =1+1`, ZWSP/bidi + formula, U+2028 + formula dinetralkan; direct formula R17 tetap pass.
- Numeric murni `-123` tidak berubah; whitespace/invisible-prefixed `-123` mengikuti keputusan conservative yang ditulis dan dites. Unicode visible valid seperti `Élodie 山田 🧾` round-trip byte-for-byte kecuali escaping CSV yang memang diperlukan.
- `csvBinary()` first cell `\uFEFFcustomer`: enam byte pertama bukan `[EF BB BF EF BB BF]`; byte setelah structural BOM adalah quote/apostrophe. Decode dimulai tepat satu structural U+FEFF lalu quote/apostrophe; user-controlled U+FEFF tetap di dalam cell representation.
- Client fallback memakai helper shared atau hasil identik untuk BOM cases; tidak ada regex formula guard kedua yang drift.
- Regression export API: piutang aging hostile formula tetap escaped; trial balance/income statement/stock card tetap BOM/status/header sama; validation error tidak menghasilkan partial CSV.

## 7. Urutan implementation

Kerjakan serial, satu task hijau sebelum berikutnya:

1. **Task 1 — R18-01 receivable aggregate int64 guard.** Sentuh `src/receivables/allocation.ts`, `src/receivables/receivable-service.ts`, `src/receivables/payment-journal.ts`, tests receivable. Tidak perlu schema migration.
2. **Task 2 — R18-02 transactional device-secret rotation.** Sentuh `src/identity/device-service.ts`, `src/server/http.ts`, `src/identity/permission-registry.ts`, `src/fraud/scanner.ts`, `src/client/admin-api.ts`, `src/client/screens/admin/DevicesScreen.tsx` + helper pendukung, tests identity/http/client/fraud. Tidak ada schema migration v1.
3. **Task 3 — R18-03 CSV BOM delta.** Sentuh shared CSV helper output lane 13, `src/server/report-csv.ts`, client accounting export model/fallback, tests CSV byte-level. Jangan mulai task ini sebelum status lane 13 jelas; bila belum merged, selesaikan Task 1-2 lalu stop untuk sequencing.

Setiap task wajib red-green-refactor dan commit terpisah. Bug implementation lain di luar tiga temuan didokumentasikan, bukan diam-diam dimasukkan ke scope.

## 8. Verifikasi akhir lane implementation

1. Jalankan focused tests untuk file yang disentuh, lalu `npm run verify` penuh.
2. Audit singkat dengan `rg`: tidak ada floating money baru pada path piutang; tidak ada plaintext `deviceSecret` di audit/log/localStorage; tidak ada implementasi regex CSV kedua yang drift.
3. Konfirmasi regression final:
   - aggregate `2^63` error domain sebelum storage;
   - pre-rotation session invalid dengan secret lama maupun baru;
   - `\uFEFF=cmd` dinetralkan dan tidak ada double-BOM bytes di awal file.
4. Bila test `identity-devices` flake lama muncul pada base lama, catat sebagai flake yang sudah diperbaiki di main; jangan klaim regression tanpa reproduksi pada base terbaru.
