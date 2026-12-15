# Arsitektur KasirSendiri

Dokumen ini adalah peta arsitektur sentral KasirSendiri. Isinya diverifikasi terhadap kode pada dasar lane `e44ca7e` (`origin/main` saat dokumen ini ditulis), bukan terhadap rencana di dokumen desain. Dokumen desain/ADR tetap penting untuk konteks keputusan, tetapi bila berbeda dengan kode, kode adalah sumber kebenaran perilaku saat ini.

Target pembaca: developer atau agent baru yang harus produktif dalam ±1 jam tanpa me-reverse-engineer ulang seluruh repo.

## Cara membaca dalam 1 jam

1. **10 menit** — baca “Bentuk sistem” dan “Peta modul `src/`”.
2. **15 menit** — ikuti “Data flow checkout sale” sambil membuka fungsi yang disebut.
3. **15 menit** — pahami “Schema versioning” sebelum menyentuh migration atau numeric code.
4. **10 menit** — baca invariant domain yang relevan dengan perubahan Anda.
5. **10 menit** — baca test/operational surface untuk memilih verifikasi yang benar.

## 1. Bentuk sistem

KasirSendiri adalah POS/kasir milik toko dengan SQLite lokal sebagai database canonical. Metadata `package.json`/README menyebut postur **online-first** dengan offline darurat, sedangkan dokumen deployment/backup memakai premis local-first. Implementasi HEAD untuk flow inti adalah API server + SQLite lokal; tidak ada modul sinkronisasi/emergency-offline terpisah. Perlakukan wording offline itu sebagai istilah produk yang belum sepenuhnya konsisten, bukan bukti adanya mode offline khusus. Prinsip domain yang terlihat langsung di kode:

- stok dihitung dari ledger `movements`, bukan kolom mutable;
- koreksi dilakukan dengan baris pembalik/reversal, bukan update/delete fakta;
- uang/quantity/percent sedang dimigrasikan ke representasi exact integer, dengan decimal string canonical di boundary API;
- permission, approval, audit, idempotency, dan migration gate bersifat fail-closed di server.

### Proses dan entry point

| Sisi | Entry point | Peran |
|---|---|---|
| Browser client | `src/client/main.tsx` → `src/client/App.tsx` | React SPA. `App` memuat status auth, memilih screen berdasar route hash dan permission, serta mempertahankan draft operasional saat sesi terkunci. |
| API server | `src/server/index.ts` | Menyiapkan runtime SQLite, seed identity/dev data, bind policy, backup dependencies, lalu membuat HTTP server. Default port `4174`, host `127.0.0.1`. |
| HTTP surface | `src/server/http.ts` + `src/server/router.ts` | `http.ts` berisi sebagian besar handler dan registry route; `router.ts` melakukan matching, auth/session/device resolution, permission/location/CSRF/body-limit enforcement. |
| Database | `src/runtime/environment.ts` + `src/db/schema.ts` | Membuka SQLite lewat `node:sqlite`, migrasi base schema, memeriksa koherensi schema, durability posture, dan process lock. |
| Build client | `vite.config.ts`, `index.html` | Vite/React build. Tidak ada framework server seperti Express; HTTP server dan router ditulis sendiri. |

`package.json` menetapkan Node `>=26 <27`. Ini bukan formalitas: runtime memakai `node:sqlite` dan TypeScript type stripping bawaan Node, dan `assertSupportedNodeRuntime` menolak major lain saat startup.

### Startup database

`prepareApplicationRuntime` melakukan urutan penting berikut:

1. menolak Node selain 26.x;
2. menentukan lokasi database dari `KASIR_DATA_ROOT` atau legacy `KASIR_DB` (keduanya tidak boleh dipakai bersamaan), atau default platform;
3. menolak path remote/relatif/symlink indirection dan menjalankan writability probe;
4. menolak first-run berbahaya bila ada sidecar SQLite tanpa database utama;
5. membuka database dengan process lock eksklusif;
6. menjalankan base migration bila schema bukan lane exact-money yang dikenali;
7. mengklasifikasi schema coherence dan menolak state exact-money yang incomplete/incoherent untuk traffic operasional;
8. mewajibkan SQLite WAL dan `synchronous=FULL` sebelum server menerima traffic.

Akibatnya, jangan membuka/menulis database production lewat path repo atau script ad-hoc. Gunakan runtime/CLI yang memang menyiapkan posture tersebut.

## 2. Peta modul `src/`

Arah dependency utama adalah:

```text
client screens
  -> client api/types -> HTTP JSON
server/index/http/router
  -> domain services
  -> posting/payments/receivables/opname/sales-returns/accounting/...
  -> identity (auth/approval/audit) + lib exact/canonical helpers
  -> node:sqlite database
```

`server` adalah composition root untuk hampir semua domain. Domain tidak memanggil client. Domain umumnya tidak membuat HTTP response sendiri; mereka melempar error/domain result yang diterjemahkan boundary HTTP.

| Modul | Tanggung jawab utama | Entry point/pintu masuk yang sering dipakai | Dependency penting |
|---|---|---|---|
| `src/client/` | React UI, screen state, formatting/input exact decimal, pemanggilan API. File `screens/*-model.ts` memisahkan logic render/validasi dari komponen. | `App.tsx`, `api.ts`, `auth.ts`, `screens/KasirScreen.tsx` | Hanya berbicara HTTP; tidak mengakses SQLite. |
| `src/server/` | HTTP transport, auth context, CSRF, routing, permission/location enforcement, response/error translation, security headers/bind/proxy policy. | `index.ts`, `http.ts`, `router.ts`; route modular di `*-routes.ts` | Memanggil semua domain service; memakai `identity` untuk actor/permission. |
| `src/posting.ts` | Inventory posting ledger: purchase/sale/transfer/adjust/reversal, idempotency `posting_requests`, nested transaction, stock availability, cost floor, reversal-only correction. | `postPurchase`, `postSale`, `postTransfer`, `postAdjust`, `postReversal`, `executePosting`, `transacted` | `movements`, accounting inventory posting, fraud audit evidence, identity actor/audit. |
| `src/payments.ts` | Dokumen sale multi-line/multi-tender, drawer sessions, bank/channel admin, exact-vs-legacy transitional sale authority, credit sale orchestration. | `postSaleDocument`, `openDrawerSession`, `closeDrawerSession` | `posting`, `accounting/sale-posting`, `customer-credit`, `receivables`, fraud evidence writer. |
| `src/transfers.ts` | Domain service instant transfer stok dan read list transfer. | `postInstantTransfer`, `listTransfers` | `posting.postTransfer`. |
| `src/read-models.ts` | Read model operasional lokasi/item/stock summary/kartu stok/movement item dengan exact response shaping. | `getLocations`, `getItems`, `getStockSummary`, `getStockCard`, `getItemMovements` | SQLite read queries, exact formatting; dipanggil handler bootstrap/stock. |
| `src/accounting/` | Double-entry journal, chart of accounts, posting-rule mapping, custody channel, sale/purchase/transfer/adjustment journal adapters, cutover/opening balance, drawer reconciliation, laporan. | `journal-service.postBusinessDocument`, `sale-posting.postSaleAccountingJournal`, `posting-rules.build*` | Dipanggil domain writers; journal immutable di schema. |
| `src/identity/` | User/role/permission/location scope, credentials, sessions/devices, bootstrap owner, approvals, policy rules, audit append/redaction/read/export. | `authorization.requireCapability`, `session-service.resolveSession`, `approvals.consumeApproval`, `audit.writeAuditEvent` | `lib`; dipakai hampir semua domain. |
| `src/customer-credit/` | Customer master/type/tier/contact, credit policy resolution/evaluation, manual hold, duplicate/merge. | `service.evaluateCustomerCreditForPosting`, `service.resolveCustomerCreditDueDateForPosting` | Dipakai sale credit; admin route sendiri. |
| `src/receivables/` | Piutang/AR: sale-credit seam, invoice/open item, payment + allocation, reversal, exposure/opening balance/read models. | `sale-credit.postExactSaleDocument`, `receivable-service`, `payment-journal` | `payments`, `posting`, accounting, customer-credit. |
| `src/receivable-reminders/` | Digest dan outbox reminder piutang, snooze/follow-up/run evidence. Delivery aktif adalah Telegram; service saat ini menolak recipient `in_app` sebagai deferred karena digest in-app V1 bersifat permission-based. | `engine.buildDigest`, `service`, `cli.ts` | read model open-items, identity actor, runtime paths. |
| `src/opname/` | Stock opname: session lifecycle, count observations, review/recount, conflict guard, posting adjustment + reversal evidence. | `session-service`, `posting-service.postOpnameSession` | `posting`, accounting inventory posting, approvals/audit. |
| `src/sales-returns/` | Return/refund anchored ke sale asal, exact math, returnable logic, refund allocation/claim, reversal khusus retur. `attachmentId` pada refund claim saat ini eksplisit ditolak karena attachment evidence belum diaktifkan. | `service`, route `server/refund-routes.ts` | `posting`, `payments`, accounting, approval/audit. |
| `src/fraud/` | Anti-fraud policy, immutable sale evidence capture, scanner AF rules, findings/review/digest/health/noncash report/scheduler. | `evidence-writer.captureSale*Evidence`, `scanner.runFraudScan` | Membaca ledger/audit/payment evidence; menulis `fraud_*`. |
| `src/attachments/` | Attachment blob/content-addressed storage, object links, lifecycle/tombstone/quarantine, reporting evidence. | `service`, `storage`, route `server/attachment-routes.ts` | identity/audit; digunakan sale/payment evidence dan backup artifact integration. |
| `src/backup/` | Backup inventory/catalog, protected backup package crypto/signing/key custody, copy/verification substrate, restore drill, continuity/replay, retention, operator CLI. | `service`, `protected-service`, `restore-drill`, `cli.ts` | db backup schema, attachment artifacts, identity, runtime durability. |
| `src/db/` | Base schema migrations v1–v24, domain migration files, exact-money EM migration/cutover/retirement machinery, durability/process lock. | `schema.applyMigrations`, migration modules | Dipakai runtime, tests, backup/restore, exact CLI. |
| `src/runtime/` | Node/data-root/schema/durability startup contract. | `environment.prepareApplicationRuntime`, `schema-contract` | `db/schema`, exact lane state. |
| `src/lib/` | Exact decimal semantics, canonical JSON/hashing, exact wire validation/formatting, app metadata, local path canonicalization, SQLite bigint/statement helpers. | `exact-values`, `exact-number`, `canonical-json` | Shared leaf module; hampir tidak bergantung ke domain. |
| `src/drill/` | Validasi/packaging evidence drill exact-money. | `exact-money-evidence` | Dipakai migration gate dan drill harness. |

### Catatan batas modul

- `src/posting.ts`, `src/payments.ts`, `src/transfers.ts`, dan `src/read-models.ts` berada di root karena merupakan core POS yang lebih tua; domain baru cenderung punya folder sendiri. Jangan menganggap root berarti “misc”.
- `src/server/http.ts` besar karena banyak handler core masih terpusat. Route yang lebih baru dipisah ke `server/*-routes.ts`.
- Beberapa nama “read model” adalah query/projection, bukan event-sourcing framework. Tidak ada message bus atau ORM.
- `stock_balance_projection` adalah projection yang di-update trigger SQLite dari `movements`; ia bukan sumber kebenaran independen. Ledger tetap `movements`.

## 3. Data flow checkout sale end-to-end

Flow ini adalah jalur exact yang dipakai UI kasir saat ini. Jalur legacy masih ada untuk kompatibilitas internal/transitional, tetapi UI mengirim exact fields.

### 3.1 Browser: cart exact, bukan float

1. `KasirScreen` membaca bootstrap item/channel/location/session lewat API.
2. `screens/kasir-model.ts` menyimpan line sebagai string exact: `qtyExact` (scale 6), `unitPriceMinor` (money scale 2/sen), `discountPercentExact` (scale 6).
3. Subtotal/total/change di UI dihitung dengan exact decimal bigint untuk preview. Komentar di kode dengan benar menyebutnya **non-authoritative**: server menghitung ulang.
4. `saleSubmissionPayload` mengirim `locationId`, `cashSessionId`, `idempotencyKey` UUID per draft sale; `lines[].itemId/qtyExact/unitPriceMinor/discountPercentExact`; dan `payments[].channelCode/amountMinor/bankId?`.
5. `submitSale` memanggil `POST /api/sales` dengan CSRF token. Setelah berhasil, idempotency key draft diganti UUID baru sehingga sale berikutnya bukan replay.

### 3.2 HTTP boundary: auth, validasi bentuk, exact contract

`POST /api/sales` diregistrasi dengan permission `sale.create`, auth wajib, CSRF, dan location selector. Router telah menyelesaikan actor user/session/device serta permission/scope sebelum handler dipanggil.

`handleSale` kemudian:

1. memvalidasi `lines` dan `payments` adalah array;
2. membangun actor domain server-side (`domainActor`) dan selalu menyertakan `actorContext` asli;
3. mendeteksi exact contract bila ada `qtyExact`, `unitPriceMinor`, `discountPercentExact`, atau `amountMinor`;
4. untuk exact contract, `exactSaleContract` menolak unknown fields pada objek line/payment (objek `credit` diteruskan untuk validasi domain) dan input exact campur sebagian (“all-or-nothing”), parse canonical quantity/money/percent strings, memastikan field legacy numeric yang ikut dikirim persis sama, menolak cross-customer financing, lalu mengembalikan bentuk `ExactSaleDocumentInput`;
5. exact path memanggil `receivables/sale-credit.postExactSaleDocument`; legacy path memanggil `payments.postSaleDocument` langsung.

`postExactSaleDocument` adalah seam transitional: exact string authoritative, lalu menurunkan numeric legacy hanya bila nilai exact-nya dapat direpresentasikan persis di boundary legacy. Ia tetap memanggil `postSaleDocument` dengan `exactInput` authoritative.

### 3.3 Preflight sebelum efek bisnis

`postSaleDocument` memvalidasi shape, actor context penuh, channel/bank aktif, customer-credit contract, dan idempotency state.

Untuk approval-backed price override atau credit override:

- payload canonical dibangun dari data server/current price;
- `classifyPostingRequest` membedakan `absent`, `replay`, atau `conflict` sebelum menyentuh one-time approval resource;
- replay exact melewati preflight approval/policy karena tidak menimbulkan efek baru;
- conflict idempotency gagal sebelum wrong-attempt budget approval terbakar;
- policy overlay dievaluasi sekali sebelum transaksi agar denial tidak mengonsumsi approval, lalu dievaluasi ulang di dalam transaksi karena policy/harga bisa berubah;
- `validateApprovalForConsumption` berjalan di luar business transaction agar denial/wrong-attempt audit dapat commit independen.

### 3.4 Satu transaction boundary besar

`executePosting(db, idempotencyKey, canonicalPayload, write)` membuka transaction lewat `transacted` (`BEGIN IMMEDIATE` pada outermost, savepoint untuk nesting). Semua efek bisnis berikut commit/rollback bersama:

1. drawer session dibaca ulang dan harus cocok `locationId` serta `deviceId`;
2. approval bila ada dikonsumsi dengan `consumeApproval` di transaction yang sama;
3. total exact sale dihitung ulang;
4. satu baris `sale_documents` dibuat dengan `ref_id` format `<seq>/JL/<location-code>/<MMYY>` dari `nextDocumentRef`, bila caller tidak memberi `refId`;
5. untuk setiap line, `postSale` memeriksa permission dan override policy, menolak effective price di bawah moving-average cost floor, memeriksa stok dengan policy negative-stock, lalu insert satu `movements` baris `type='sale'` dengan qty negatif, `from_loc` lokasi sale, `ref_id` sale, actor/device/idempotency key line, serta unit cost/price/discount evidence;
6. trigger schema v20 ikut memutakhirkan `stock_balance_projection` setelah insert movement;
7. setiap tender insert `payment_allocations` dengan channel/bank/amount dan idempotency key per payment;
8. bila exact input ada, fraud evidence immutable ditulis: `fraud_sale_line_evidence` per movement line dan `fraud_sale_payment_evidence` per allocation;
9. audit `sale.document.posted` ditulis;
10. `postSaleAccountingJournal` membangun journal double-entry: cost dibaca dari movement yang baru ditulis, `buildSaleJournalLines` (dipanggil dengan `taxMode: 'none'` pada flow ini) membuat COGS/inventory, tender cash/bank/clearing, receivable financing, discount, dan revenue, lalu `postBusinessDocument` memvalidasi mapping akun aktif, dimensions, counterparty, exactly-one-side per line, serta total debit = total credit nonzero;
11. untuk credit sale, invoice piutang `receivable_documents` dibuat sebagai `businessWrite` dalam posting journal yang sama, dengan snapshot policy/hash/approval linkage;
12. audit khusus credit/approval ditulis bila relevan;
13. cached result dimasukkan ke `posting_requests` di outer transaction.

Bila satu langkah gagal, semua langkah di atas rollback. Sale tidak boleh setengah-posted: dokumen, movement, payment allocation, fraud evidence, audit, journal, invoice, dan idempotency result satu nasib.

### 3.5 Response dan read-side

Response HTTP `201` berisi `refId`, `movementIds`, totals legacy transitional, totals exact `*Minor`, `exactStatus` per-field, `paymentAllocationIds`, `journalId`, dan bila kredit `receivableDocumentId`/policy metadata. Client membersihkan cart dan memakai allocation ids untuk menautkan bukti pembayaran bila ada.

Read-side tidak membaca “cart”. Ia membaca:

- `sale_documents`/`payment_allocations` untuk dokumen settlement;
- `movements`/`stock_balance_projection` untuk stok dan kartu stok;
- `accounting_journal_*` untuk laporan akuntansi;
- fraud scanner membaca evidence/facts lalu menulis `fraud_scan_runs`, `fraud_findings`, `fraud_finding_sources`, dan `fraud_checkpoints`.

### 3.6 Fraud pipeline setelah sale

Fraud detection bukan interceptor sinkron yang memblokir sale. Pada exact sale, evidence ditangkap atomic bersama sale. `runFraudScan` kemudian:

1. membaca cash sessions, sale evidence, movements, sale documents, payment allocations, dan audit events;
2. menandai coverage `partial` bila ada sale movement tanpa `fraud_sale_line_evidence` (misalnya data legacy yang tidak punya exact evidence);
3. mengevaluasi rule AF01/AF02/AF03/AF04/AF06 terhadap immutable policy input;
4. insert finding baru berdasarkan `dedup_key`, sumber bukti per finding, audit `fraud.finding.created`;
5. update highwater checkpoint dan status scan run atomically.

Karena evidence lama bisa hilang pada data legacy, coverage scan harus dibaca sebelum mengartikan “tidak ada finding” sebagai bersih. AF05 berbeda: `af05.noncash_claim_report` ada di policy surface, tetapi scanner tidak mengevaluasinya dan `readNonCashClaimReport` tidak membaca toggle itu; non-cash claim adalah report read-model berstatus `unverified_external_claim`, dan test boundary membuktikan report itu tidak menghasilkan `fraud_findings`.

## 4. Schema versioning: main v1–v24 vs exact-money 9xx

### 4.1 Main schema stream

`SCHEMA_VERSION` di `src/db/schema.ts` adalah **24**. `applyMigrations(db)` tanpa target berhenti di v24. Runtime startup tidak menjalankannya pada lane exact-money yang dikenali; di luar lane itu startup mencoba migrasi base ke target default, sedangkan schema yang lebih baru/unknown tetap gagal fail-closed. Migration berjalan dalam satu transaction, foreign-key check wajib bersih, lalu `PRAGMA user_version` diset ke target.

Ringkasan owner per versi:

| Versi | Isi utama yang terverifikasi |
|---|---|
| v1 | `locations`, `items`, ledger `movements`, view `movement_stock`, trigger no-update/no-delete movement. |
| v2 | rebuild `movements_v2` menjadi ledger yang lebih kaya: type sale/purchase/transfer/adjust/bundle_out/reversal, unit cost/price/discount evidence, dan linkage `reversal_of`. |
| v3 | unique partial index one-reversal-per-original, `actor_id`, dan tabel idempotency `posting_requests`. |
| v4 | kode lokasi. |
| v5 | bank/payment channel, cash sessions, `sale_documents`, `payment_allocations`, trigger immutable untuk dokumen/alokasi. |
| v6 | auth users/roles/sessions/devices/credentials, approvals, policy, audit substrate. |
| v7 | accounting chart/rules/counterparty/journal entries/lines, settlement/drawer/opening-balance tables. |
| v8 | seed `rules-opening-balance-v1` posting-rule lines untuk opening balance account mapping. |
| v9 | guard bundle-out. |
| v10 | receivable reminder config/recipient/delivery/run/outbox. |
| v11 | installation identity, backup inventory/copies/verifications, restore incarnations, dan continuity markers. |
| v12 | supersede opening-balance rules v1 dan aktifkan v2 yang membatasi opening balance ke akun neraca plus offset `3900`. |
| v13 | customer credit master/policy/hold/evaluation/merge substrate. |
| v14 | receivable documents/payments/allocations dan sale rules v2 untuk piutang. |
| v15 | attachment blobs/documents/links/events. |
| v16 | stock opname sessions/lines/count observations/interim movements, inventory adjustment/reversal evidence, dan document sequences. |
| v17 | sales return/refund claim/line/allocation/reversal substrate. |
| v18 | fraud policy/evidence/scan/finding/review/checkpoint substrate. |
| v19 | backup protected-package/key/copy/restore/retention substrate. |
| v20 | `stock_balance_projection` dibuat dan di-backfill dari `movements` yang ada; trigger insert movement menjaga projection berikutnya. |
| v21 | **sengaja tidak dipakai**: komentar di schema menyatakan lane piutang-pagination tidak membutuhkan migration. Jangan “memperbaiki” gap ini dengan mengisi v21 belakangan. |
| v22 | catalog hygiene indexes untuk item/movement. |
| v23 | covering index journal-line scoped untuk report aggregation. |
| v24 | receivables outstanding projection. |

Main stream tetap contiguous 1→24 meskipun v21 no-op. Migration baru produk biasa harus memakai nomor main berikutnya dan tetap masuk lewat `schema.ts`; jangan menaruhnya di 9xx.

### 4.2 Exact-money lane-local 901–905

Exact-money bukan “v25” dan bukan migration otomatis. Slice EM-6 sampai EM-10 memakai target lane-local:

| Schema | Slice | State/kemampuan |
|---|---|---|
| 901 | EM-6 | staging dan conversion evidence/report untuk inventory/sale/payment/cash-session numeric legacy. |
| 902 | EM-7 | core exact-storage conversion/rebuild. |
| 903 | EM-8 | customer-credit/policy/approval exact conversion dengan mapping certified. |
| 904 | EM-9 | control DDL activation lane; setelah activation sah, exact authority aktif dan write dual-shape (`price` + `price_minor`, `qty` + `qty_scaled`, dst.). |
| 905 | EM-10 | retirement-control lane; setelah retirement execution sah, legacy numeric columns/view staging dipensiunkan dan exact-only menjadi authority. |

`validateTypeScriptMigrationSteps` memberi target `>=901` aturan khusus: bila current version masih di bawah 901, base lane dihitung sebagai **900** dan step TypeScript harus contiguous 901,902,... sampai target. Angka 900 adalah sentinel/batas aritmatika lane di kode migrasi, bukan schema produksi yang pernah valid. Mekanisme ini membuat lane exact terpisah dari main stream.

Kenapa dual-numbering ada:

1. main schema v1–v24 adalah upgrade base yang boleh berjalan saat startup;
2. exact-money D7 melarang automatic on-boot migration: slice harus explicit owner-triggered maintenance window, writer lain berhenti, satu writer SQLite, rehearsal dua proses, backup/drill evidence sah;
3. lane local harus dapat bergerak serial tanpa berebut nomor v25+ dengan lane produk lain; ADR 0017 menyatakan nomor lane-local non-final dan final numbering dikunci saat integrasi ke main;
4. runtime perlu membedakan state maintenance exact dari schema produk biasa agar startup POS fail-closed, bukan diam-diam berjalan di schema setengah jadi.

### 4.3 Arti “dormant capability”

“Dormant” berarti struktur/control row exact-money sudah ada tetapi **belum menjadi authority operasional**. Contohnya:

- pada EM-9, control DDL/report/activation state dapat ada sebelum exact authority diaktifkan;
- pada EM-10, retirement control/report dapat ada dengan status `dormant` sebelum eksekusi retirement yang sah;
- activation/retirement hanya sah bila precondition artifact, backup/restore drill evidence, execution window, owner approval, report hash chain, dan provenance/database anchor konsisten;
- report migration/activation/retirement immutable.

Runtime `schema-contract` membagi state secara kasar:

- v24 tanpa exact-money authority tables = base schema valid;
- 901–903 = quiet-window conversion states yang **belum** operational;
- 904 hanya operational bila activation evidence koheren dan dual-write shape terlihat;
- 905 hanya operational bila retirement evidence koheren dan exact-only shape terlihat;
- dormant/missing/incomplete/inconsistent markers menyebabkan startup operasional ditolak fail-closed.

Rollback lane ini bukan reverse SQL downgrade. ADR 0017/D8 menerima rollback hanya lewat backup/restore dengan precondition lengkap karena immutable evidence tidak boleh “diedit balik”.

## 5. Invariant inti dan mekanisme enforcement

Invariant di bawah adalah kontrak yang paling sering menentukan desain perubahan. “Schema” berarti CHECK/FK/UNIQUE/trigger SQLite; “service” berarti validasi domain sebelum/di dalam transaction; “process” berarti gate operasional/CLI.

| Domain | Invariant inti | Enforcement utama |
|---|---|---|
| Exact numeric | Boundary/API baru memakai decimal/minor string canonical; uang minor integer scale-2, quantity/percent exact scale-6; tidak ada float/epsilon sebagai authority baru. | `lib/exact-values` + `exact-number` parse/format/hitung exact; static guard `scripts/check-exact-money-static.ts` menolak pola baru seperti `parseFloat`, REAL money column baru, epsilon authority, unsafe `Number(...)`, dan movement write legacy-only. |
| Inventory ledger | `movements` append-only; koreksi lewat reversal row; idempotency key unik; sale qty negatif/purchase positif/transfer pair berbagi `ref_id`. | Trigger no-update/no-delete, reversal uniqueness/FK/check shape, `posting_requests`, service `postSale/postPurchase/postTransfer/postReversal`. |
| Stock projection | Projection boleh mempercepat read tetapi tidak boleh menjadi sumber kebenaran terpisah. | Trigger v20 update `stock_balance_projection` pada insert movement; ledger tetap `movements`. |
| Sale/payment | Sale multi-line/multi-tender atomic; dokumen dan allocation immutable; drawer yang dipakai harus open dan cocok lokasi/device; exact totals wajib memenuhi `total_tendered + total_financed - total = change` dan `change <= total_tendered`; harga override/stock override memerlukan permission/policy dan audit. | Schema immutable triggers + service `postSaleDocument` dalam satu transaction; permission server-side; exact totals; approval consume atomik. |
| Idempotency/approval | Key yang sama dengan payload sama = replay; payload berbeda = conflict; approval one-time dan tidak boleh terbakar oleh idempotency conflict. | canonical payload hash + `posting_requests`; `classifyPostingRequest` sebelum consume; `consumeApproval` memvalidasi payload hash/live actor/session/device dalam transaction bisnis. |
| Accounting | Jurnal double-entry balanced nonzero; setiap line tepat satu sisi debit/credit; akun aktif dan dimensions/counterparty wajib sesuai posting rule; koreksi lewat reversal/correction entry, bukan edit. | `validateLines`, posting-rule mappings, CHECK debit/credit, immutable triggers pada journal entries/lines dan banyak accounting fact tables. |
| Customer credit/piutang | Financing memerlukan exact input dan credit contract; cross-customer financing dilarang; exposure/hold/policy dievaluasi server-side; piutang dan allocation facts append-only/dikoreksi lewat reversal/correction. | `evaluateCustomerCreditForPosting`, due-date resolver, approval/policy audit, schema immutable triggers receivable. |
| Opname | Count/observation dan adjustment evidence immutable; session lifecycle/versioned; overlap aktif terhadap movement/reversal/opname lain harus terdeteksi sebelum posting. | Schema immutable triggers, `version`/expected version checks, `assertNoActiveOpnameOverlap`, scan interim movements, approval-backed posting. |
| Sales return/refund | Return/refund anchored ke sale asal; allocation tidak boleh melebihi returnable/refundable exact; fakta immutable dan reversal/exchange dicatat eksplisit. | exact allocation math di `sales-returns`, immutable triggers refund/return, service reversal khusus. |
| Identity/audit/approval | Client tidak authoritative untuk actor/permission; audit append-only dan payload redacted/bounded; perubahan privileged diaudit. | Router resolve session/device/permission; server-derived `ActorContext`; audit schema/write API; approval lifecycle + wrong-attempt accounting. |
| Fraud | Policy content/evidence/finding facts immutable; scan harus menyatakan coverage; finding deduplicated. | fraud schema triggers/singleton active policy, evidence capture atomic with sale, `dedup_key`, checkpoint transaction. |
| Attachment | Blob content-addressed oleh SHA-256 dan byte size; fakta upload/link/event tidak dihapus; removal berupa tombstone/quarantine/retention lifecycle. | storage hash/size validation, immutable triggers blob/attachment/link/event, lifecycle service. |
| Backup/continuity | Backup package harus authenticated/protected; key custody dan catalog owner-controlled; restore/continuity harus dibuktikan drill, bukan diasumsikan. | crypto envelope/signing/key epochs, manifest/hash, protected restore drill, continuity markers/replay journal, immutable backup schema rows. |
| Schema/runtime | Database tidak boleh berjalan pada schema unknown atau exact-lane incomplete; satu proses memegang database; durability harus aktif. | `schema-contract`, process lock, WAL + synchronous FULL startup gate, fail-closed errors. |

Aturan praktis saat mengubah invariant:

1. enforcement terkuat harus sedekat mungkin ke database/transaction, bukan hanya UI;
2. validasi service boleh memberi error operasional yang baik, tetapi schema tetap harus fail-closed;
3. bila menambah fakta bisnis baru, putuskan sejak awal apakah immutable/append-only dan bagaimana reversal/correction-nya;
4. jangan memakai trigger/projection untuk menyembunyikan mutation ledger yang seharusnya append-only.

## 6. Test infrastructure

### 6.1 Default gate

`npm run verify` adalah gate utama lokal/CI:

1. `npm run typecheck` (`tsc --noEmit`);
2. `npm run check:exact-money-static`;
3. `npm test` (`node --test tests/*.test.ts`).

Perhatikan glob `tests/*.test.ts`: ia hanya menjangkau test top-level, bukan `tests/scale/` atau `tests/drill/`. Itu berarti harness khusus harus dipanggil eksplisit; jangan menganggap hijau `npm test` berarti full rehearsal sudah berjalan.

### 6.2 Fixture patterns

Pola yang dipakai test top-level:

- domain unit/integration test umumnya membuka `new DatabaseSync(':memory:')`, menjalankan `applyMigrations(db)`, lalu seed minimal lewat SQL langsung dan/atau service call;
- `tests/helpers/posting-actor.ts` dan `posting-actor-context.ts` membuat actor/context konsisten tanpa mengambil auth dari client;
- HTTP test membuat server asli dengan `createServer(db)`, listen di `127.0.0.1` port acak, bootstrap owner, enroll device, login, lalu memakai cookie session/device + `x-csrf-token`;
- banyak fixture sengaja insert SQL langsung untuk menyiapkan state historis/immutable yang tidak bisa atau tidak boleh dibuat ulang lewat service produksi;
- fixture exact-money (`tests/helpers/exact-money-*`) membangun database pre-migration deterministic, evidence precondition canonical, lalu menjalankan chain EM6→EM10 dengan hash report dari slice sebelumnya;
- static-guard seeds di `tests/fixtures/exact-money-static-seeds/` membuktikan scanner mendeteksi pola terlarang, sementara `scripts/exact-money-static-baseline.json` adalah ratchet legacy debt; baseline tidak boleh diregenerasi diam-diam.

Konsekuensi: direct SQL fixture bukan license untuk bypass invariant. Migration, CHECK, FK, dan immutable triggers tetap aktif; fixture yang memalsukan state harus jelas sebagai test harness/historical fixture.

### 6.3 Production-scale rehearsal harness

Harness skala ada di `tests/scale/` + `scripts/scale/`; README operasionalnya berada di `scripts/scale/README.md`. Dataset production profile deterministic: 10.000 item, 500 customer, 100.000 sale documents selama 120 hari dari anchor tetap, sekitar 145 ribu sale movements, transfer pairs, piutang berkala, dan opname sessions. Direct insert dipakai karena service layer memakai jam nyata; insert tetap tunduk pada schema constraint/triggers dan dual-write exact semantics.

Mode penting:

- `node --test tests/scale/` — fast small-profile suite yang memverifikasi determinisme, exactness, benchmark harness, backup smoke, memory smoke;
- `KASIR_SCALE_REHEARSAL=1 node --test tests/scale/production-scale-rehearsal.test.ts` atau `node scripts/scale/run-rehearsal.ts` — full rehearsal opt-in;
- output artifacts ditulis ke temp dir/`KASIR_SCALE_ARTIFACT_ROOT`, bukan repo.

Harness mengukur read endpoints seperti bootstrap catalog, open-items piutang, kartu stok, trial balance, income statement; write operations seperti drawer open, sale exact/credit, idempotent replay/conflict, transfer concurrent batch, opname approval posting, drawer close; plus protected backup create/verify/restore drill dan memory samples. Threshold berasal dari pengukuran aktual dengan headroom, bukan angka performa arbitrer.

### 6.4 Drill evidence harness

`node scripts/drill/run-drills.ts --drill <restore|power-loss|continuity|rollback> --work-dir <dir> --artifact <file>` menghasilkan JSON evidence schema v1. Artifact menyatakan production tidak disentuh dan activation tidak dicoba, lalu berisi command reproduksi, environment, serta evidence terstruktur.

Yang dibuktikan test drill:

- **restore**: working copy dihancurkan dan terbukti tidak usable, protected restore/artifact scan/tamper negative pass, semantic equality meliputi row counts, table checksums, exact minor probes, attachment byte hashes, database-wide comparison, dan forward restore matrix legacy v7/v11/v19/v23 ke schema saat ini;
- **power-loss**: child writer dibunuh paksa saat write burst, WAL recovery berjalan, process lock dapat diambil ulang, integrity check ok, dan partial batch tidak terlihat;
- **continuity/rollback**: evidence lifecycle continuity/replay/rollback dikonsumsi oleh exact-money validation dengan binding installation/schema/app/backup/execution window.

`src/drill/exact-money-evidence.ts` memvalidasi bundle lintas drill dan hash; `tests/drill/drill-evidence.test.ts` juga membuktikan artifact yang missing lifecycle field atau tidak cocok binding ditolak.

### 6.5 Exact-money positive-chain probe

“Probe harness” utama adalah `scripts/prove-exact-money-positive-chain.ts` dan test `tests/exact-money-positive-chain-probe.test.ts`. Probe dry-run mengeluarkan rencana production chain lengkap dalam urutan runbook:

```text
evidence-em6 → em6-migrate → evidence-em7 → em7-migrate
→ evidence-em8 → em8-migrate → em9-control-ddl → evidence-em9
→ em9-activate → em10-control-ddl → evidence-em10 → em10-retire
```

Step evidence harus memakai `exact-money-operator-entrypoint.ts`; step migration harus memakai `exact-money-production-migration.ts`; drill-command adapter hanya dibawa pada evidence EM9/EM10. Probe menolak proof root di dalam repo dan memvalidasi shape output activation/retirement. Ini adalah harness positive-chain proof, bukan izin untuk menjalankan production migration tanpa owner window.

### 6.6 Browser QA harness

`npm run test:browser` menjalankan `tests/browser-qa/run.ts`. Harness ini:

1. build client production ke artifact dir;
2. memakai fixture SQLite deterministik dan menjalankan API asli pada loopback;
3. bootstrap owner lewat UI/API flow;
4. memakai `playwright-core` dengan Chrome/Edge yang sudah terinstall di host, bukan browser download;
5. menelusuri surface matrix desktop/mobile, menangkap screenshot/console/page/network errors, focus/overflow/nav-height/accessibility evidence, dan known-product-issue matching;
6. menulis screenshot, report, logs, dan fatal-error artifacts ke `artifacts/browser-qa/latest/`.

Harness ini sengaja tidak termasuk `npm run verify` karena membutuhkan browser sistem lokal; CI menjalankannya sebagai job terpisah.

## 7. Operational surfaces

### 7.1 npm scripts

| Command | Fungsi |
|---|---|
| `npm run dev:api` | Menjalankan API server lokal langsung dari source TypeScript lewat `src/server/index.ts`. Hormati `KASIR_DATA_ROOT`/legacy `KASIR_DB`; jangan arahkan ke database produksi kecuali memang sengaja. |
| `npm run dev:client` | Menjalankan Vite dev server untuk React client. |
| `npm run build` | Build client production. |
| `npm run verify` | Typecheck + exact-money static guard + top-level tests. Ini gate minimum sebelum merge. |
| `npm run test:browser` | Browser QA end-to-end terpisah; butuh Chrome/Edge sistem. |
| `npm run gate:posting -- setup|rows|reverse-sale` | Hands-on posting gate kecil di `artifacts/posting-gate.db` untuk membuktikan purchase/sale/reversal ledger. |
| `npm run recovery:owner` | Break-glass owner recovery CLI. Ia menolak password statis/umum, merevoke sesi, dan menulis audit; jangan dipakai sebagai cara biasa membuat user. |
| `npm run piutang:reminder:daily` | CLI reminder piutang harian; konfigurasi/privacy/recipient/outbox berada di domain `receivable-reminders`. |
| `npm run backup:operator -- <command>` | Operator CLI backup di `src/backup/cli.ts`. |

### 7.2 Backup operator CLI

Command yang dikenali: `create`, `list`, `verify`, `copy`, `verify-copy`, `drill`, `provision-signing-key`, `register-recovery-key`, `configure-catalog`.

Perilaku penting yang terverifikasi:

- CLI login sebagai user dengan password dan device secret dari environment, lalu menjalankan permission/audit seperti operator lain;
- `create/list/verify/drill` memakai protected backup substrate, catalog, signing/recovery key dependencies, manifest dan restore drill;
- `provision-signing-key`, `register-recovery-key`, dan `configure-catalog` membutuhkan owner decision reference serta evidence custody/catalog yang sesuai;
- `copy` dan `verify-copy` masih ada di parser tetapi saat ini melempar error karena plaintext copy path sudah retired dan protected off-device copy packaging belum diaktifkan. Jangan menulis dokumentasi/runbook seolah command itu berfungsi.

### 7.3 Exact-money maintenance/ops surface

Exact-money production migration tidak diekspos sebagai npm script biasa karena bukan operasi routine. Surface utamanya:

- `src/db/exact-money-operator-entrypoint.ts` — mengobservasi quiet window, membuat/menyegel backup-restore-drill evidence precondition;
- `src/db/exact-money-production-migration.ts` — mengeksekusi slice migration/activation/retirement setelah artifact valid;
- `scripts/prove-exact-money-positive-chain.ts` — merencanakan/membuktikan positive chain CLI production;
- `scripts/exact-money-drill-command-adapter.mjs` — adapter drill yang dipakai evidence lane EM9/EM10;
- `scripts/em0-*` dan `scripts/em5-*` — rehearsal/semantic snapshot/restore proof lanes untuk exact-money;
- `scripts/ops/preflight-check.ts` — preflight owner window: path database/backup/ops, process inventory, artifact mapping EM8, minimum free space, dan evidence JSON;
- `scripts/ops/post-migration-smoke.ts`, `power-loss-drill.ts`, `usb-rotate.ts` plus wrapper `.cmd` — operational checks/rotation/drill di luar app runtime.

Prinsipnya sama dengan D7/D8: jalankan hanya dalam explicit owner maintenance window, writer lain berhenti, backup/restore preconditions lengkap, artifact fresh untuk window itu. Probe/test dry-run bukan authorization operasional.

### 7.4 Drill/scale commands yang berguna

```powershell
# drill evidence individual
node scripts/drill/run-drills.ts --drill restore --work-dir <work> --artifact <artifact.json>
node scripts/drill/run-drills.ts --drill power-loss --work-dir <work> --artifact <artifact.json>

# scale fast suite / full rehearsal
node --test tests/scale/
$env:KASIR_SCALE_REHEARSAL='1'; node --test tests/scale/production-scale-rehearsal.test.ts

# positive-chain dry-run probe; root harus di luar repo
node scripts/prove-exact-money-positive-chain.ts --root <outside-repo> --dry-run
```

### 7.5 CI gates

`.github/workflows/ci.yml` punya dua job utama:

1. `verify` berjalan di `ubuntu-latest` dan `windows-latest` dengan Node 26: checkout, `npm ci`, `npm run verify`, lalu `npm audit --audit-level=high`;
2. `browser-qa` berjalan di `windows-latest` dengan Node 26: `npm ci`, `npm run test:browser` pada loopback ports yang dikontrol, lalu upload screenshots/report/logs/fatal-error artifacts.

Tidak ada deployment gate di workflow ini. CI hijau berarti static/unit/top-level gate dan browser QA terpisah; ia tidak menggantikan full scale rehearsal atau exact-money production owner evidence.

## 8. Jalan cepat saat mengubah sistem

- Mengubah checkout: mulai dari `KasirScreen`/`kasir-model` → `handleSale` → `postExactSaleDocument` → `postSaleDocument` → `postSale` → `sale-posting`/`journal-service`; tambahkan test top-level untuk invariant dan HTTP boundary.
- Mengubah schema: tentukan apakah ini main migration produk (`schema.ts` nomor berikutnya) atau exact-money lane; jangan campur. Perbarui startup/schema contract bila runtime state berubah.
- Mengubah exact numeric: baca `lib/exact-values`, jalankan static guard, dan cari dual-write/legacy compatibility boundary sebelum menambah kolom/field.
- Mengubah journal: posting rules/adapters menentukan semantic lines, tetapi `journal-service` tetap penjaga balance/dimensions/immutability.
- Mengubah operational migration/backup: evidence dan drill adalah bagian fitur, bukan appendix. Perubahan CLI harus tetap fail-closed bila precondition artifact hilang atau tidak cocok.
- Bila ragu apakah tabel boleh diupdate: cari trigger no-update/no-delete di migration file; bila immutable, desain reversal/correction/tombstone/event baru.
