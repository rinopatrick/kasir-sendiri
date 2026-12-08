# Adversarial review — integration batch `40dcd17..a3f6300`

Tanggal review: 2026-12-08  
Branch review: `docs/adversarial-review-batch3`  
Lane: read-only; dokumen ini adalah satu-satunya output yang ditulis.

## Scope dan metode

Saya membaca diff lengkap `git diff 40dcd17 a3f6300`, daftar commit, client/server contract, permission registry, service layer, dan test/browser-QA yang disentuh batch. Batch berisi 12 commit dan 38 file (+4322/-144). Perlu dicatat sejak awal: dalam range ini tidak ada file produksi `anti-fraud` atau opening-balance/cutover yang berubah; attachment ops report juga sebagian besar pre-existing. Karena itu verdict untuk area-area tersebut membedakan dengan tegas antara “bersih karena terbukti” dan “tidak dapat disertifikasi karena tidak ada deliverable dalam range”.

Enam risiko yang diaudit: permission bypass, exactness violation, reversal-only doctrine, test weakening, attachment evidence-of-claim boundary, dan UI contract mismatch.

## Ringkasan temuan

| ID | Severity | Area | Temuan |
|---|---:|---|---|
| F-01 | **high** | refund-ui / exactness | Qty retur dan reversal inventory masih diproyeksikan lewat `Number`/SQLite REAL; guard finite-mismatch di `exactQtyNumber` tidak throw, sehingga qty exact scale-6 dapat berbeda dari movement operasional. |
| F-02 | **medium** | opname-ui / permission + UI contract | Client menganggap permission aksi opname sebagai `read`, tetapi endpoint list/detail menuntut `inventory.opname.read` exact. Role count-only/review-only/post-only melihat modul lalu gagal total. |
| F-03 | **medium** | opname-ui / UI contract | Client tidak mengenali error code server `opname_stale_version`/`opname_invalid_state`; konflik versi/state jatuh ke pesan generik dan instruksi recovery salah. |
| F-04 | **medium** | refund-ui / permission boundary | Surface “Retur Admin” terbuka untuk cashier karena hanya membutuhkan `sales_return.read`; seed cashier memiliki permission itu, sedangkan seed admin justru tidak. Ini bukan bypass mutasi, tetapi merupakan inversion/exposure permission-model. |
| F-05 | **medium** | attachment ops reports / exactness | Report missing payment evidence memproduksi `amountMinor` canonical dari fallback SQL `ROUND(pa.amount * 100)` atas legacy REAL, lalu UI menampilkannya seolah exact. |
| F-06 | **low** | refund-ui / permission defense-in-depth | Route reversal/verify claim menerima `sales_return.read` sebagai alternative permission. Service layer saat ini tetap menolak tanpa permission exact, jadi tidak ada bypass eksploitatif, tetapi gate route dan registry tidak konsisten serta rapuh terhadap refactor. |
| F-07 | **medium** | test evidence | Test batch kuat untuk adapter reminder, tetapi tidak mengeksekusi boundary exactness refund/opname atau role-matrix cashier/admin/opname custom. Bukti “no money arithmetic” terutama regex source-text, sehingga F-01/F-02/F-03 lolos. |

## Temuan detail

### F-01 — high: exactness qty retur rusak di projection inventory legacy

**Evidence**

- `src/sales-returns/service.ts:23-31` — `exactQtyNumber()` mengonversi exact scale-6 ke `Number(text)`. Outer `if` mendeteksi mismatch roundtrip, tetapi cabangnya hanya throw bila `numeric` tidak finite; finite-but-inexact tetap jatuh ke `return numeric`.
- `src/sales-returns/service.ts:200-204` — movement retur sellable ditulis ke tabel legacy `movements.qty` memakai `exactQtyNumber(line.calc.qtyScaled)`, sementara exact authority terpisah di `sales_return_lines.qty_scaled/qty_text`.
- `src/sales-returns/reversal.ts:88-94` — reversal membaca `movements.qty` legacy dengan `-Number(original.qty)`, melakukan stock check dalam float (`Number(stock.qty) + inverseQty`), lalu menulis inverse movement sebagai number.
- `src/sales-returns/reversal.ts:15` dan `src/sales-returns/claims.ts:16` — pola `bigintOf` masih melewati `Number(value)` untuk nilai non-bigint; berbahaya untuk integer besar bila driver mengembalikan number lossy.

**Repro reasoning**

1. Buat sale/returnable line dengan qty besar atau fractional scale-6, misalnya qty retur `9007199254.740991`.
2. `Number('9007199254.740991')` dibulatkan oleh IEEE-754. `parseExactDecimal(numeric)` menghasilkan decimal shortest-roundtrip yang berbeda dari string input, sehingga outer predicate di `exactQtyNumber` true.
3. Karena numeric tetap finite, inner `if (!Number.isFinite(numeric))` false; tidak ada throw. Nilai yang sudah lossy dikembalikan dan ditulis sebagai `movements.qty`.
4. `sales_return_lines.qty_scaled` menyimpan qty exact yang berbeda dari `movements.qty`. Reversal kemudian memakai movement lossy sebagai sumber inverse, jadi stock tidak kembali ke nilai exact awal. Bahkan untuk fractional kecil, SQLite REAL adalah binary floating-point; shortest roundtrip JS tidak membuktikan representasi biner exact.
5. Stock check reversal juga dilakukan dengan `SUM(qty)` REAL dan arithmetic JS, sehingga boundary negative-stock dapat bergeser oleh error floating-point.

**Mengapa ini bukan sekadar legacy compatibility**

Komentar di service menyebut exact authority tetap ada di return line row. Itu benar untuk audit money/qty line, tetapi movement projection bukan read-only cosmetic: reversal dan stock availability mengkonsumsinya sebagai input operasional. Dengan demikian shadow REAL secara efektif ikut menentukan invariant inventory.

**Rekomendasi fix**

- Jangan memakai `movements.qty` REAL untuk keputusan retur/reversal. Baca/tulis `qty_scaled` exact (bigint) dan hitung stock exact dengan bigint, sebagaimana lane opname sudah lakukan.
- Jika shadow legacy harus diisi, perlakukan sebagai non-authoritative display-only; fail-closed bila exact qty tidak dapat diproyeksikan tanpa kehilangan, termasuk finite mismatch.
- Perbaiki guard `exactQtyNumber` agar throw pada setiap mismatch, bukan hanya non-finite; idealnya hapus konversi ini sepenuhnya dari path authority.
- Ganti `bigintOf` agar tidak pernah melalui `Number`; baca integer SQLite dengan bigint mode atau tolak fail-closed.
- Tambahkan integration test yang membuktikan exact line qty, movement qty, reversal qty, dan stock akhir bit-for-bit/string-for-string sama untuk scale-6 fractional dan nilai di atas `Number.MAX_SAFE_INTEGER`.

### F-02 — medium: permission model opname client/server tidak sepakat tentang `read`

**Evidence**

- `src/client/screens/opname-model.ts:21-27` — `opnameCapabilities().read` true bila actor memiliki salah satu dari `inventory.opname.read/create/count/review/post`.
- `src/client/auth.ts:27` — modul `#/opname` juga visible untuk union permission aksi.
- `src/identity/permission-registry.ts:248-259` — registry memetakan `GET /api/opname/sessions` dan `GET /api/opname/sessions/:id` secara eksplisit ke `inventory.opname.read`; endpoint aksi dipetakan ke permission masing-masing.
- `src/opname/session-service.ts:179-195` — detail read menolak actor tanpa `inventory.opname.read`.

**Repro reasoning**

1. Buat custom role dengan hanya `inventory.opname.count` (atau review/post) tanpa `inventory.opname.read`.
2. Actor itu sah secara registry untuk submit count/review/post, tetapi client menampilkan modul opname dan lolos guard `caps.read`.
3. `refreshList()` memanggil endpoint list yang menuntut read exact; actor menerima 403 dan tidak dapat memilih/membuka sesi untuk menjalankan permission aksi yang memang ia miliki.
4. Inverse-nya juga membingungkan: actor dengan read tetapi tanpa count/review dapat membaca metadata, tetapi copy/capability model tidak menjelaskan pemisahan ini.

Ini bukan permission bypass; tidak ada data atau mutasi yang lolos. Ini contract mismatch akses yang membuat role composition valid secara registry tidak dapat digunakan.

**Rekomendasi fix**

- Putuskan satu model canonical: bila permission aksi memang menyiratkan read, berikan `inventory.opname.read` pada grant role/authorization atau izinkan alternative read di server secara eksplisit; bila tidak, client hanya boleh menganggap exact `inventory.opname.read` sebagai read dan harus menyediakan deep-link/workflow non-list untuk actor aksi-only.
- Tambahkan role-matrix integration test untuk read-only, count-only, review-only, post-only, dan kombinasi count+review.

### F-03 — medium: error contract opname tidak mengenali stale/state code server

**Evidence**

- `src/server/opname-routes.ts:92-93` — domain error selain `opname_uncounted_lines` diteruskan apa adanya sebagai API code; domain service memakai `opname_stale_version` dan `opname_invalid_state`.
- `src/client/screens/opname-model.ts:38-46` — client hanya mengenali `stale_version`, `opname_version_conflict`, atau `invalid_state` sebagai conflict. Ia tidak mengenali `opname_stale_version` maupun `opname_invalid_state`.
- `src/client/screens/OpnameScreen.tsx:14-23` — hanya state `conflict` yang menghasilkan instruksi “Versi sesi berubah. Muat ulang sesi…”. Semua code lain jatuh ke generic humanized error.

**Repro reasoning**

1. Dua operator membuka sesi yang sama. Operator A melakukan transisi sehingga version naik.
2. Operator B submit count/review/post dengan `expectedSessionVersion` lama.
3. Server mengembalikan 409 `opname_stale_version` (atau invalid state pada race/state transition lain).
4. Client tidak memetakan code itu ke `conflict`; operator tidak diberi instruksi reload yang benar dan dapat mengulang aksi dengan asumsi jaringan/validasi umum.

**Rekomendasi fix**

- Samakan kontrak code melalui shared constants atau contract test generated dari route/domain errors.
- Tambahkan browser/integration test dua actor atau mutation version untuk membuktikan copy recovery yang benar.

### F-04 — medium: “Retur Admin” terbuka ke cashier; grant read terlalu coarse dan role seed inverted

**Evidence**

- `src/client/auth.ts:30-31` — `#/retur` visible untuk `sales_return.read|create`; `#/admin/retur` visible untuk siapa pun yang memiliki `sales_return.read`.
- `src/client/screens/admin/SalesReturnsScreen.tsx:319-321` — screen admin hanya mengecek `sales_return.read`.
- `src/identity/authorization.ts:76-94` — seed cashier memiliki `sales_return.read` dan `sales_return.create`.
- `src/identity/authorization.ts:38-74` — seed admin tidak memiliki permission `sales_return.*` sama sekali.
- `src/sales-returns/read-models.ts:100-110` dan `:124-130` — read model klaim mencakup channel, bank, verification method/reference/reason, actor verify/cancel, dan journal id.
- `src/client/screens/admin/sales-return-admin-model.ts:65-74` — action reversal/verification memang disembunyikan bila permission sensitive tidak ada; jadi tidak ada mutasi yang terbuka hanya karena screen terlihat.

**Repro reasoning**

1. Login sebagai cashier default.
2. Karena cashier memegang `sales_return.read`, modul “Retur Admin” muncul dan screen lolos guard.
3. Cashier dapat melihat antrian retur/klaim dalam location scope, termasuk referensi verifikasi bank/provider dan journal linkage. Server memang mengizinkan ini karena permission read yang sama, jadi root cause bukan client-only.
4. Sebaliknya admin default tidak melihat surface admin retur karena seed admin tidak memiliki read. Ini inversion operasional yang sangat mencurigakan untuk surface berlabel admin.

Saya tidak menemukan bukti bahwa cashier dapat reverse/verify: kedua service mengecek `sales_return.reverse`/`sales_return.claim.verify` exact. Severity karena itu medium, bukan critical. Namun permission `sales_return.read` saat ini mencampur kebutuhan cashier membuat retur dengan kebutuhan backoffice meninjau klaim sensitif.

**Rekomendasi fix**

- Pisahkan permission misalnya `sales_return.read_own_context`/`sales_return.create_context` untuk cashier versus `sales_return.admin.read` atau `sales_return.claim.read` untuk review klaim.
- Atau, bila desain memang membolehkan cashier membaca semua claim, dokumentasikan keputusan itu dan perbaiki seed admin agar tidak inverted.
- Tambahkan browser/API role-matrix test untuk cashier, admin, owner, dan custom read-only.

### F-05 — medium: attachment ops report memanufaktur `amountMinor` exact dari legacy REAL

**Evidence**

- `src/attachments/reporting.ts:121-147` — fallback `CAST(ROUND(pa.amount * 100) AS INTEGER)` menghasilkan `amount_minor` bila exact fraud/payment evidence projection belum ada.
- `src/client/screens/admin/AttachmentsScreen.tsx:32-35` — nilai itu dirender melalui `rupiahExactMinor` seolah canonical minor exact.

**Repro reasoning**

`pa.amount` adalah legacy REAL major amount. Mengalikannya dengan `100` dalam floating point lalu membulatkan adalah arithmetic money pada representasi non-exact. Untuk data dua-desimal yang bersih hasilnya sering tampak benar, tetapi report tidak membuktikan invariant exactness; data legacy/import dengan presisi tambahan atau error floating dapat dibulatkan menjadi minor canonical tanpa penanda uncertainty. UI kemudian menghapus distinction antara exact evidence dan derived fallback.

**Rekomendasi fix**

- Jangan mengisi `amountMinor` canonical dari fallback REAL. Gunakan `fpe.amount_minor` exact bila tersedia; bila tidak, expose `amountMinor:null`/`amountUnknown:true` atau field `legacyAmountDisplay` non-authoritative.
- Jika transisi legacy mengharuskan estimasi, tampilkan label “legacy approximate” dan jangan memakai formatter exact minor.
- Tambahkan test fixture legacy non-integer/edge precision yang membuktikan fail-closed/unknown rather than silent rounding.

### F-06 — low: alternative permission pada route mutation refund adalah weakening gate, walau service masih authoritative

**Evidence**

- `src/server/refund-routes.ts:390` — reversal route: primary `sales_return.reverse`, alternative `sales_return.read`.
- `src/server/refund-routes.ts:392` — verify claim route: primary `sales_return.claim.verify`, alternative `sales_return.read`.
- `src/server/router.ts:624-635` — router menerima OR semantics atas primary/alternatives.
- `src/sales-returns/reversal.ts:36` dan `src/sales-returns/claims.ts:35` — service tetap menuntut capability exact sebelum evaluasi policy/mutasi.

**Repro reasoning**

Actor dengan hanya `sales_return.read` dapat melewati route gate untuk POST mutation, lalu ditolak service dengan `forbidden`. Saya tidak menemukan path yang melewatkan service check, jadi ini bukan bypass eksploitatif hari ini. Tetapi alternative itu tidak memiliki tujuan fungsional: service check terjadi sebelum approval evaluation, sehingga read-only actor tetap tidak dapat memulai approval exception. Inkonsistensi ini melemahkan invariant “route gate mencerminkan registry” dan berbahaya bila service-layer check nanti direfactor.

**Rekomendasi fix**

- Hapus `alternativePermissions: ['sales_return.read']` pada kedua route mutation, atau dokumentasikan invariant mengapa lifecycle actor berbeda benar-benar diperlukan.
- Tambahkan negative API test read-only actor untuk reversal/verify yang assert 403 dan tidak ada journal/movement/claim mutation.

### F-07 — medium: test evidence belum membuktikan invariant yang paling riskan

**Evidence**

- `tests/client-sales-return-model.test.ts:161-178` — test “no money arithmetic” terutama membaca source screen dan regex; assertion negatif hanya mendeteksi pola langsung `refundTotalMinor\s*[+*\/-]` dan tidak mengeksekusi server/client boundary.
- `tests/client-opname-model.test.ts:24-28` — permission test tidak assert nilai `read` untuk action-only permission dan tidak membuktikan server endpoint reachable.
- `tests/browser-qa/run.ts:288-331` — browser QA membuat satu owner (`qaowner`) dan menjalankan journey refund sebagai owner; tidak ada cashier/admin/custom-role matrix.
- `tests/receivables-reminder-integration.test.ts:97-108` — sebagai kontras, adapter reminder punya negative test fail-closed exact projection yang baik.

**Repro reasoning**

Test-test ini tidak membuktikan hal yang klaimnya paling penting:

1. Tidak ada test server refund yang memaksa qty scale-6 fractional/besar lalu membandingkan exact line, movement, reversal, dan stock akhir.
2. Tidak ada test role-matrix yang membedakan cashier read context, admin claim review, count-only opname, dan review-only opname.
3. Tidak ada browser/API test yang memicu `opname_stale_version` dan assert copy recovery.
4. Negative source-regex dapat memberi rasa aman palsu karena hanya memeriksa teks implementasi, bukan invariant runtime.

Saya tidak menemukan bukti test lama sengaja dihapus/dilonggarkan dalam batch. Yang saya temukan adalah test-gap material dan beberapa assertion proxy yang terlalu lemah untuk invariant yang diklaim.

**Rekomendasi fix**

- Tambahkan integration test server exactness untuk F-01 sebelum mengandalkan refund UI di production.
- Tambahkan role-matrix API/browser test untuk F-02/F-04.
- Tambahkan stale-version opname test dan assert exact API code + UI recovery copy.
- Pertahankan source-copy regression tests, tetapi jangan perlakukan mereka sebagai bukti exactness atau authorization.

## Boundary reversal-only dan attachment evidence — hasil positif yang terverifikasi

### Reversal-only doctrine

Saya tidak menemukan edit/delete affordance pada retur:

- Cashier copy menyatakan riwayat immutable dan tidak ada edit/hapus (`src/client/screens/SalesReturnScreen.tsx`, didukung regression copy test `tests/client-sales-return-model.test.ts:173-178`).
- Admin copy dan eligibility menyatakan correction hanya reversal whole-document (`src/client/screens/admin/SalesReturnsScreen.tsx:148`, `:209-225`; model eligibility di `sales-return-admin-model.ts:65-74`).
- Server reversal membuat dokumen/journal/inventory inverse baru (`src/sales-returns/reversal.ts:68-107`).
- Klaim unverified yang ikut dibatalkan tidak dihapus; status berubah menjadi `cancelled` dengan actor/timestamp/reason (`src/sales-returns/reversal.ts:98-100`).

Catatan: F-01 mengurangi kepercayaan pada correctness inventory reversal, tetapi bukan karena destructive edit/delete; masalahnya exactness inverse movement.

### Attachment evidence-of-claim boundary

Boundary ini relatif kuat:

- `src/sales-returns/claims.ts:23-24` — verification methods dibatasi pada owner attestation/bank mutation/provider export; `attachmentId` non-null eksplisit ditolak.
- `src/client/screens/admin/SalesReturnsScreen.tsx:98-102` — UI selalu mengirim `attachmentId:null`.
- `src/client/screens/admin/SalesReturnsScreen.tsx:188` — copy menyatakan bukti foto/file tidak otomatis memverifikasi klaim.
- `src/client/screens/admin/AttachmentsScreen.tsx:100` dan `:146` — copy report menegaskan evidence review bukan settlement confirmation, bukan fraud verdict, dan missing evidence adalah operational exception.
- `src/client/screens/admin/attachment-admin-model.ts:28-35` — label review sengaja tetap state token, tidak berubah menjadi “verified/settled”.

Saya tidak menemukan path batch yang menjadikan attachment sebagai settlement proof. Temuan F-05 adalah exactness report, bukan boundary breach.

## Verdict per area

### 1. Opname-ui — **not clean / perlu fix sebelum dianggap aman**

- Exact input qty client canonical dan tidak melakukan browser money arithmetic; approval payload menampilkan hash/version/total server.
- Tidak ada destructive edit/delete evidence; recount/exclude/cancel adalah lifecycle pre-posting.
- Namun permission read contract F-02 dan error-code contract F-03 adalah defect nyata.
- Permission redaction bookkeeping/cost pada server terlihat berlapis (`detailView` hanya mengisi field sesuai review/stock/cost permission). Saya tidak membuktikan bypass data dari UI.

### 2. Refund-ui — **fail pada exactness; permission surface perlu redesign**

- F-01 high adalah blocker untuk klaim exact inventory/refund chain.
- UI money display menggunakan `rupiahExactMinor` dan tidak menghitung total authoritative di browser; itu positif.
- Reversal-only doctrine dan attachment boundary terbukti baik.
- F-04 menunjukkan surface/permission model retur admin tidak koheren; F-06 bukan bypass tetapi harus dirapikan.

### 3. Antifraud-ui — **tidak dapat disertifikasi dari batch ini**

`git diff --name-only 40dcd17 a3f6300` tidak memuat file produksi anti-fraud atau UI fraud. Yang ada hanya interaksi pre-existing attachment/fraud vocabulary di smoke/docs. Saya tidak menemukan regression batch yang mengubah fraud copy menjadi settlement verdict, tetapi tidak ada deliverable antifraud-ui di range untuk diverdict “clean”. Jika task antifraud-ui memang seharusnya masuk batch integration ini, maka batch incomplete.

### 4. Task10 reminder adapter — **clean dengan catatan legacy outbox**

- Adapter membaca projection dengan bigint mode dan `exactSqliteBigInt` (`src/receivable-reminders/store.ts:47-76`).
- Engine menjumlah amount sebagai bigint dan output minor string (`src/receivable-reminders/engine.ts:90-156`).
- Negative test membuktikan non-integer exact projection fail-closed (`tests/receivables-reminder-integration.test.ts:97-108`).
- Konversi outbox legacy REAL dibatasi `<= Number.MAX_SAFE_INTEGER` dan hanya integer minor (`src/receivable-reminders/store.ts:79-86`), jadi tidak ada fractional money arithmetic; tetap sebaiknya dihapus ketika schema outbox exact tersedia.
- Permission service/router konsisten untuk digest/config/recipient/run/snooze sepanjang evidence yang saya baca.

### 5. Task11 opening balance — **absen dari batch; tidak terbukti clean**

Tidak ada file produksi opening-balance/cutover dalam diff range. Adapter reminder memang menguji opening-unknown receivable (`tests/receivables-reminder-integration.test.ts:53-76`), tetapi itu bukan implementasi/verifikasi task11 opening balance. Verdict: bukan “clean”; statusnya **not delivered/not certifiable in this batch**.

### 6. Attachment ops reports — **boundary bersih, exactness belum bersih**

- Permission report `attachment.read` dan service read bytes/metadata berlapis; saya tidak menemukan owner-only byte leak baru.
- Boundary evidence-vs-settlement/fraud terbukti baik.
- F-05 mencegah verdict clean karena nominal report dapat dimanufaktur dari legacy REAL dan ditampilkan sebagai exact minor.

## Verdict akhir batch

**Tidak bersih.** Satu high exactness defect pada refund inventory/reversal harus diperbaiki sebelum batch dianggap memenuhi invariant exactness. Permission/contract issues opname dan refund-admin bersifat medium tetapi nyata. Adapter reminder task10 adalah bagian paling kuat; opening balance dan antifraud-ui tidak dapat disertifikasi karena tidak ada deliverable dalam range. Tidak ada bukti destructive edit/delete pada refund evidence dan tidak ada bukti attachment dijadikan settlement proof.
