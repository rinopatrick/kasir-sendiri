Kamu lane `post-migration-input-validation-hardening`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib: TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push.

PRECONDITION KERAS — jangan mulai implementasi sebelum semua benar:
1. Migrasi produksi exact-money sudah selesai dan lane post-migration 01–08 sudah selesai atau Patrick secara eksplisit menjadwalkan lane ini paralel. Jangan menimpa pekerjaan lane lain.
2. Lane ini bukan lane migrasi produksi. Implementasi boleh menyiapkan migrasi schema/data, analyzer dry-run, repair tool, dan runbook; eksekusi repair produksi tetap memerlukan owner gate/runbook terpisah.
3. Baca `docs/reviews/adversarial-round16-2026-12.md` dan probe baseline `tests/adversarial-round16-probe.test.ts` terlebih dahulu. Audit serupa sudah ada; jangan menduplikat audit. Bangun langsung di atas lima finding R16-01..R16-05.
4. Freeze implementasi lane planning sudah berakhir hanya untuk lane eksekusi yang menerima prompt ini. Jika prompt ini dipakai sebelum owner membuka freeze, berhenti.

BASIS EVIDENCE HEAD: inventaris ini digrounding pada commit `cda1bab7543972058387e7589a914d3402a0e0d8`. Verifikasi ulang line numbers di branch kerja sebelum mengedit karena lane lain dapat menggeser baris.

## Sasaran end-state

Input validation menjadi satu invariant yang sama di seluruh lapisan: route/service write path, canonical approval validator, konsumsi approval, schema/migration checkpoint, dan pencarian. Unicode bisnis yang sah harus round-trip byte-for-byte; control/format character yang tidak punya makna bisnis ditolak atau dinormalisasi hanya untuk index pencarian, bukan untuk mengubah master data secara diam-diam.

## Inventory defect dan titik kode nyata

### R16-01 — approval intake menerima discount >100%

Evidence audit: `docs/reviews/adversarial-round16-2026-12.md:35-48`; probe: `tests/adversarial-round16-probe.test.ts:275-304`.

Titik kode:
- `src/server/http.ts:2132-2155` — `sale.price_override` dinormalisasi lewat `buildSalePriceOverrideApprovalInput()` sebelum `requestApproval()`.
- `src/payments.ts:358-459` — builder approval. `discountPercentExact` diparse/canonicalize di `:387-404`, tetapi tidak ada range check 0–100.
- `src/payments.ts:433-434` — builder memanggil shape validator.
- `src/payments.ts:461-467` — `assertSaleLineShape()` hanya memastikan `discountPercent` zero/positive; tidak menolak `>100`.
- `src/identity/approvals.ts:210-219` — decimal canonical validator hanya finite/canonical/nonnegative.
- `src/identity/approvals.ts:253-295` — service-side canonical `sale.price_override` validator memvalidasi struktur, tetapi `line.discountPercent` di `:269` tidak dibatasi 100.
- `src/identity/approvals.ts:792-821` — `requestApproval()` canonicalizes payload lalu menjalankan validator defense-in-depth; inilah gerbang yang seharusnya menolak payload kotor internal maupun HTTP.
- Kontras: posting exact movement sudah benar. `src/posting.ts:510-513` menolak percent di luar 0–100, dan final schema movement memiliki `CHECK (discount_percent_scaled >= 0 AND <= 100000000)` di `src/db/exact-money-em10-retirement.ts:205-206`. Jadi bug utama adalah approval intake/canonical queue, bukan direct posting.

Desain target:
1. Tambahkan domain invariant eksplisit `discountPercent` berada pada interval `[0,100]` pada tiga lapisan:
   - request builder `buildSalePriceOverrideApprovalInput()` setelah exact/legacy agreement dan sebelum payload dibuat;
   - service-side `assertCanonicalSalePriceOverridePayload()` agar internal caller tidak bisa bypass HTTP;
   - consumption/execute path tetap fail-closed bila menemukan row approval historis yang kotor.
2. Validasi percent harus memakai exact decimal/rate representation, bukan hanya `Number`, agar nilai canonical seperti `100.000000` dan boundary scale-6 konsisten. `src/lib/exact-values.ts` sudah memiliki `parsePercentString()`/`percentFromExactDecimal()`; posting memakai scaled units dengan 100% = `100000000`.
3. Error harus deterministic dan sama semantiknya dengan posting: `discount percent must be between 0 and 100` atau pesan turunan yang jelas. Jangan hanya mengandalkan error turunan `financed amount exceeds sale due` karena invariant bisnisnya adalah percent domain invalid.
4. Jangan rewrite payload approval historis. Payload snapshot/hash adalah evidence immutable. Row pending/approved yang invalid harus ditolak saat consume/decide sesuai lifecycle approval yang ada dan diberi remediation operasional, bukan diedit.

### R16-02 — display name customer menerima NUL, zero-width, bidi control

Evidence audit: `docs/reviews/adversarial-round16-2026-12.md:50-61`; probe: `tests/adversarial-round16-probe.test.ts:305-325`.

Titik kode:
- `src/customer-credit/service.ts:81-88` — helper `text()`/`optionalText()` hanya non-empty, trim, dan max length; tidak ada charset/control validation.
- `src/customer-credit/service.ts:177-207` — `createCustomer()` memakai `text(input.displayName, 'displayName')` default max 300 lalu menyimpan apa adanya.
- `src/customer-credit/service.ts:211-224` — `updateCustomer()` memakai helper yang sama untuk patch `displayName`.
- `src/customer-credit/service.ts:265-270` — contact person `name` juga memakai `text(input.name, 'name')`; audit temuan berfokus customer display name, tetapi threat model visual-confusable yang sama berlaku pada contact name.
- `src/customer-credit/duplicate-warning.ts:6-7` — duplicate normalization sudah memakai `NFKC`, lowercase Unicode-aware JS, dan menghapus non-letter/number untuk matching. Ini matching-only dan tidak mengubah master data; pertahankan prinsip itu.
- UI hanya render teks; tidak boleh dijadikan security boundary. Contoh input: `src/client/screens/customer/CustomerList.tsx:64`, edit di `src/client/screens/customer/CustomerDetail.tsx:59`.

Desain target:
1. Buat helper shared, misalnya `src/lib/unicode-input.ts`, dengan API yang jelas seperti:
   - `assertDisplayText(value, field, max): string` — non-empty setelah trim, max length tetap dalam UTF-16 code units agar kompatibel invariant existing, lalu reject semua Unicode control/format chars yang tidak sah.
   - `assertMultilineText(value, field, max): string` untuk notes bila masih dipertahankan; boleh mengizinkan hanya `\n`, `\r`, `\t` sebagai whitespace control yang sah.
2. Reject set minimal untuk display/name/code-like fields:
   - semua `Cc` control (`\u0000`–`\u001f`, `\u007f`–`\u009f`);
   - semua `Cf` format/invisible chars, termasuk ZWSP/ZWNJ/ZWJ dan bidi controls seperti `\u202a`–`\u202e`, `\u2066`–`\u2069`.
   Gunakan Unicode property escape `[\p{Cc}\p{Cf}]` atau whitelist explicitly; jangan blacklist tiga karakter probe saja.
3. Jangan normalize master Unicode yang valid. `Élodie 山田 🧾` harus tetap round-trip byte-for-byte. NFKC/lowercase hanya untuk duplicate/search index, bukan overwrite display master.
4. Terapkan helper ke customer create/update dan contact-person write. Evaluasi juga field customer lain yang tampil ke operator (`legalName`, `address`, `city`, `region`, `externalReference`) dalam task yang sama; minimal displayName dan contact name wajib.
5. Client boleh memberi `maxLength`/pesan error sebagai UX, tetapi server/service tetap authority.

### R16-03 — notes 501–1000 valid menurut service tetapi gagal audit cap 500

Evidence audit: `docs/reviews/adversarial-round16-2026-12.md:63-74`; probe: `tests/adversarial-round16-probe.test.ts:341-350`.

Titik kode:
- `src/customer-credit/service.ts:195-197` — create customer mengizinkan `notes` max 1000.
- `src/customer-credit/service.ts:219-223` — update customer mengizinkan `notes` max 1000.
- `src/customer-credit/service.ts:265-270` — contact person notes juga max 1000.
- `src/customer-credit/service.ts:331` — credit notes max 1000.
- `src/customer-credit/service.ts:204-207` — audit menerima `view` lengkap setelah create; update juga mengaudit before/after view lengkap di jalur berikutnya.
- `src/identity/audit.ts:174-180` — audit writer menolak setiap string payload >500.
- `src/db/customer-credit-migration.ts:45-77` — `customers.notes TEXT` tidak punya batas panjang.

Desain target — pilih satu invariant tertulis:
1. **Rekomendasi utama:** turunkan batas input notes customer/contact/credit menjadi **500 UTF-16 code units**, sama dengan audit cap. Ini paling sederhana dan menghilangkan mismatch.
2. Bila owner menolak penurunan batas bisnis, alternatif sah adalah mempertahankan master notes max 1000 tetapi audit payload memakai redaction/truncation deterministic khusus field panjang, dengan metadata panjang asli. Alternatif ini harus persetujuan tertulis owner; jangan silent truncation generik di audit writer.
3. Service input cap dan audit representation harus dites pada 499/500/501/1000/1001. Error harus terjadi sebelum write bisnis, bukan rollback setengah transaksi karena audit writer.

### R16-04 — schema `items` tidak punya boundary panjang/charset SKU/name

Evidence audit: `docs/reviews/adversarial-round16-2026-12.md:76-84`; probe: `tests/adversarial-round16-probe.test.ts:352-359`.

Titik kode:
- `src/db/schema.ts:51-58` — base `items` hanya `sku TEXT NOT NULL UNIQUE`, `name TEXT NOT NULL`.
- `src/db/exact-money-em10-retirement.ts:139-147` — final post-retirement `items` mempertahankan shape bebas panjang/charset.
- `src/server/seed.ts:13-30` — seed dev menulis SKU/name kecil dan bersih; tidak ada endpoint write produk umum lain yang ditemukan di HEAD, sehingga schema defense penting.
- `src/db/catalog-hygiene-migration.ts:3-10` — migration v22 hanya index `items_name_idx`.
- Read/display path: `src/server/http.ts:1288`, `src/client/types.ts:314`, picker kasir/stock/opname memakai `sku`/`name` apa adanya.

Desain target:
1. Contract tertulis: `sku` 1–64 chars ASCII alnum plus `-_.` tanpa whitespace/control; `barcode` nullable 1–128 ASCII printable; `name` 1–200 chars Unicode valid, trim non-empty, reject `\p{Cc}\p{Cf}`; `unit` 1–30 chars atau whitelist business units.
2. Tambahkan validator application-level untuk future item write/import/master-data tooling. Helper dibuat walau HEAD belum punya endpoint create/update item.
3. Tambahkan schema enforcement dengan migration expand/contract pada post-retirement shape: buat tabel baru dengan CHECK yang dapat diekspresikan SQLite, copy hanya rows bersih, rename, recreate index, foreign-key check. SQLite tidak bisa menambah CHECK tanpa rebuild.
4. Dua lapis: schema membatasi panjang/charset ASCII untuk SKU/barcode; service/migration validator menolak Unicode controls pada `name`/`unit`. Untuk `name`, schema minimal panjang; kontrol Unicode tetap application validation.
5. Jangan mengubah price/movement semantics.

### R16-05 — search customer case-insensitive tidak Unicode-complete

Evidence audit: `docs/reviews/adversarial-round16-2026-12.md:86-94`; probe: `tests/adversarial-round16-probe.test.ts:309-321`.

Titik kode:
- `src/customer-credit/service.ts:593-624` — `listCustomers()` memakai `LIKE ? COLLATE NOCASE`; SQLite `NOCASE` ASCII-centric.
- `src/db/customer-credit-migration.ts:78` — index `customers_display_name_idx` juga `COLLATE NOCASE`.
- `src/customer-credit/duplicate-warning.ts:6-7` — runtime JS sudah melakukan NFKC/lowercase Unicode-aware untuk duplicate matching.
- `src/customer-credit/service.ts:595` — query `q` di-trim tanpa max length/escape semantics. Jangan redesign search di luar scope; dokumentasikan `%`/`_` sebagai adjacent behavior bila relevan.

Desain target:
1. Tambahkan normalized columns terpisah, bukan mengubah master: `customers.display_name_search`, `customers.code_search`, dan bila phone ikut query maka `customers.phone_search`.
2. Definisikan helper shared `foldCustomerSearchText(value)`: NFKC, Unicode-aware lowercase/casefold JS, trim, collapse whitespace. Hanya untuk matching/index.
3. Query `q` difold dengan helper sama, lalu SQL memakai normalized columns dan index baru.
4. Migration harus TypeScript-aware karena SQLite tidak bisa NFKC/Unicode lowercase. Gunakan dukungan TypeScript migration di `src/db/schema.ts:788-790`: scan rows, hitung fold di JS, update normalized columns dalam transaksi.
5. Jangan scan seluruh tabel untuk pencarian reguler; pertahankan LIMIT 200 dan index normalized columns.

## Migrasi data historis yang sudah kotor

Buat analyzer dry-run pada backup/copy database produksi dengan laporan JSON/CSV per finding. Jangan auto-repair destructive tanpa owner gate.

1. **Approval discount kotor** — scan approval `sale.price_override` status `pending`/`approved` dengan line discount >100. Jangan rewrite snapshot/hash. Expire/cancel lewat lifecycle sah atau putuskan tidak consumable; consumption tetap reject. Sale historis yang sudah terposting tidak diubah; koreksi hanya reversal/correction business flow.
2. **Customer control chars** — scan `customers.display_name`, contact names, dan field display lain untuk `\p{Cc}\p{Cf}`. Output id/code, kategori char, panjang, status. Jangan silent-strip master. Repair terkontrol harus update bisnis beraudit atau owner edit manual; merged terminal tidak diubah.
3. **Notes >500** — scan `customers.notes`, `customer_contact_persons.notes`, `customer_credit_policies.credit_notes`. Jika cap 500 diterima, produksi hanya dimigrasi setelah owner memilih truncate terkontrol dengan backup/export bukti atau memilih desain audit-redaction. Jangan truncate diam-diam dalam migrasi schema.
4. **Items kotor** — scan final post-retirement `items` untuk SKU invalid/>64, barcode invalid/>128, name empty/>200/control, unit invalid. Migration rebuild fail-closed bila row kotor belum diputuskan. Jangan drop row item karena direferensikan movements/sale history; repair mempertahankan `id`.
5. **Search backfill** — deterministic/idempotent. Verifikasi row dengan normalized column kosong padahal source non-empty atau mismatch sample fold. Catat `CUSTOMER_SEARCH_FOLD_VERSION=1` agar semantic fold masa depan menjadi migration eksplisit.

## Test plan wajib

TDD red-green-refactor. Probe lama `tests/adversarial-round16-probe.test.ts` adalah baseline adversarial; jangan dihapus. Tambahkan test final yang menegaskan invariant baru; update ekspektasi probe hanya bila memang dijadikan regression final oleh convention repo.

1. Discount approval:
   - builder rejects exact/legacy `discountPercent=100.000001` dan `101`;
   - accepts exactly `0` dan `100` karena 100% valid pada domain existing;
   - exact/legacy conflict tetap error conflict;
   - `requestApproval()` service-side rejects canonical payload >100 tanpa membuat row;
   - consumption fixture approval kotor historis fails closed; tidak ada sale document/payment/movement partial write.
2. Unicode display:
   - `Élodie 山田 🧾` round-trip byte-for-byte;
   - NUL, ZWSP/ZWNJ/ZWJ, bidi override/isolate, C0/C1 ditolak pada create/update displayName dan contact name;
   - whitespace-only ditolak dan trim behavior existing tidak regression;
   - duplicate warning Unicode/fullwidth tetap pass.
3. Notes boundary:
   - notes 500 accepted end-to-end dan audit row written;
   - notes 501 rejected sebelum business write bila cap 500 dipilih; tidak ada customer/policy/audit partial row;
   - notes 1001 rejected; failure transaction atomic.
4. Items:
   - schema test direct insert SKU 65 chars, SKU NUL/bidi/space, barcode invalid, name empty/201/control gagal setelah migration;
   - valid Unicode product name di bawah cap accepted; seed `SP-59`/`BUKU-38` accepted;
   - fixture kotor fail-closed dengan laporan jelas; fixture bersih migrasi sukses dan `PRAGMA foreign_key_check` kosong.
5. Unicode search:
   - `Élodie` ditemukan oleh lowercase `élodie`;
   - case contract tambahan seperti `STRASSE`/`straße` hanya dites bila owner mendefinisikan full casefold;
   - exact-case dan ASCII behavior tidak regression;
   - query NFKC-equivalent menemukan master tanpa mengubah display master.
6. Migration/backfill: analyzer idempotent; laporan dirty fixture deterministic terurut.
7. Verifikasi: test target, lalu `npm run verify` wajib. Bila UI attributes ditambahkan, jalankan browser smoke relevan bila tersedia, tetapi UI bukan authority.

## Urutan eksekusi yang direkomendasikan

1. **Task 1 — shared unicode/text validation primitives + unit tests.** Helper validation dan fold search, coverage charset/boundary; belum menyentuh service.
2. **Task 2 — discount approval invariant.** Red test builder/canonical approval, implement exact range checks, test consume dirty fixture. Severity tertinggi dan independen.
3. **Task 3 — customer text hardening + notes decision.** Terapkan helper pada customer/contact fields; implement cap 500 (rekomendasi) atau owner-approved audit-redaction; atomicity regression.
4. **Task 4 — customer search migration dan query change.** Normalized columns/backfill/index, ubah `listCustomers()`, regression Unicode.
5. **Task 5 — item validation domain dan hardened schema migration.** Validator, migration rebuild, schema tests, dirty-data analyzer.
6. **Task 6 — ops artifacts dan runbook.** Dry-run analyzer/report dan dokumentasi repair produksi di `ops/`/`docs/`; eksekusi produksi tetap owner gate.
7. **Task 7 — final adversarial regression dan review.** Semua R16-01..R16-05 punya test final, lalu `npm run verify` dan `code-review-and-quality` sebelum ownership gate Patrick.

Jangan mengubah direct-posting semantics yang sudah benar hanya untuk konsistensi kosmetik. Jangan memperluas lane ke auth/user display name, reminder recipient, atau nama lokasi kecuali owner memperluas scope; dokumentasikan sebagai adjacent attack surface bila ditemukan.
