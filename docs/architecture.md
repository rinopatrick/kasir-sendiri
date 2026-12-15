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

KasirSendiri adalah POS/kasir milik toko dengan SQLite lokal sebagai database canonical. Postur produknya **online-first** terhadap server toko; offline hanya jalur darurat. Prinsip domain yang terlihat langsung di kode:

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
2. menentukan data root eksplisit `KASIR_DATA_ROOT`, override legacy `KASIR_DB` yang tidak boleh digabung dengan `KASIR_DATA_ROOT`, atau default platform;
3. menolak path remote/relatif/symlink indirection dan menjalankan writability probe;
4. menolak first-run berbahaya bila ada sidecar SQLite tanpa database utama;
5. membuka database dengan process lock eksklusif;
6. menjalankan base migration bila schema masih di jalur base/non-exact;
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
| `src/transfers.ts` | HTTP/domain adapter transfer stok. | `postTransferDocument` melalui handler transfer | `posting.postTransfer`. |
| `src/read-models.ts` | Read model operasional stok/item/transfer/kartu stok dengan exact response shaping. | handler `/api/bootstrap`, stock/transfer endpoints | SQLite read queries, exact formatting. |
| `src/accounting/` | Double-entry journal, chart of accounts, posting-rule mapping, custody channel, sale/purchase/transfer/adjustment journal adapters, cutover/opening balance, drawer reconciliation, laporan. | `journal-service.postBusinessDocument`, `sale-posting.postSaleAccountingJournal`, `posting-rules.build*` | Dipanggil domain writers; journal immutable di schema. |
| `src/identity/` | User/role/permission/location scope, credentials, sessions/devices, bootstrap owner, approvals, policy rules, audit append/redaction/read/export. | `authorization.requireCapability`, `session-service.resolveSession`, `approvals.consumeApproval`, `audit.writeAuditEvent` | `lib`; dipakai hampir semua domain. |
| `src/customer-credit/` | Customer master/type/tier/contact, credit policy resolution/evaluation, manual hold, duplicate/merge. | `service.evaluateCustomerCreditForPosting`, `service.resolveCustomerCreditDueDateForPosting` | Dipakai sale credit; admin route sendiri. |
| `src/receivables/` | Piutang/AR: sale-credit seam, invoice/open item, payment + allocation, reversal, exposure/opening balance/read models. | `sale-credit.postExactSaleDocument`, `receivable-service`, `payment-journal` | `payments`, `posting`, accounting, customer-credit. |
| `src/receivable-reminders/` | Digest dan pengiriman reminder piutang (in-app/Telegram), snooze/follow-up/outbox/run evidence. | `engine.buildDigest`, `service`, `cli.ts` | read model open-items, identity actor, runtime paths. |
| `src/opname/` | Stock opname: session lifecycle, count observations, review/recount, conflict guard, posting adjustment + reversal evidence. | `session-service`, `posting-service.postOpnameSession` | `posting`, accounting inventory posting, approvals/audit. |
| `src/sales-returns/` | Return/refund anchored ke sale asal, exact math, returnable logic, refund allocation/claim, reversal khusus retur. | `service`, route `server/refund-routes.ts` | `posting`, `payments`, accounting, attachments/approval/audit. |
| `src/fraud/` | Anti-fraud policy, immutable sale evidence capture, scanner AF rules, findings/review/digest/health/noncash report/scheduler. | `evidence-writer.captureSale*Evidence`, `scanner.runFraudScan` | Membaca ledger/audit/payment evidence; menulis `fraud_*`. |
| `src/attachments/` | Attachment blob/content-addressed storage, object links, lifecycle/tombstone/quarantine, reporting evidence. | `service`, `storage`, route `server/attachment-routes.ts` | identity/audit; digunakan sale/payment evidence dan backup artifact integration. |
| `src/backup/` | Backup inventory/catalog, protected backup package crypto/signing/key custody, copy/verify, restore drill, continuity/replay, retention, operator CLI. | `service`, `protected-service`, `restore-drill`, `cli.ts` | db backup schema, attachment artifacts, identity, runtime durability. |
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
4. untuk exact contract, `exactSaleContract` menolak unknown fields dan input exact campur sebagian (“all-or-nothing”), parse canonical quantity/money/percent strings, memastikan field legacy numeric yang ikut dikirim persis sama, menolak cross-customer financing, lalu mengembalikan bentuk `ExactSaleDocumentInput`;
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
4. satu baris `sale_documents` dibuat dengan `ref_id` format dokumen `.../JL/<location>/<seq>`;
5. untuk setiap line, `postSale` memeriksa permission dan override policy, menolak effective price di bawah moving-average cost floor, memeriksa stok dengan policy negative-stock, lalu insert satu `movements` baris `type='sale'` dengan qty negatif, `from_loc` lokasi sale, `ref_id` sale, actor/device/idempotency key line, serta unit cost/price/discount evidence;
6. trigger schema v20 ikut memutakhirkan `stock_balance_projection` setelah insert movement;
7. setiap tender insert `payment_allocations` dengan channel/bank/amount dan idempotency key per payment;
8. bila exact input ada, fraud evidence immutable ditulis: `fraud_sale_line_evidence` per movement line dan `fraud_sale_payment_evidence` per allocation;
9. audit `sale.document.posted` ditulis;
10. `postSaleAccountingJournal` membangun journal double-entry: cost dibaca dari movement yang baru ditulis, `buildSaleJournalLines` membuat COGS/inventory, tender cash/bank/clearing, receivable financing, discount, revenue, tax lines, lalu `postBusinessDocument` memvalidasi mapping akun aktif, dimensions, counterparty, exactly-one-side per line, serta total debit = total credit nonzero;
11. untuk credit sale, invoice piutang `receivable_documents` dibuat sebagai `businessWrite` dalam posting journal yang sama, dengan snapshot policy/hash/approval linkage;
12. audit khusus credit/approval ditulis bila relevan;
13. cached result dimasukkan ke `posting_requests` di outer transaction.

Bila satu langkah gagal, semua langkah di atas rollback. Sale tidak boleh setengah-posted: dokumen, movement, payment allocation, fraud evidence, audit, journal, invoice, dan idempotency result satu nasib.

### 3.5 Response dan read-side

Response HTTP `201` berisi `refId`, `movementIds`, totals legacy transitional, totals exact `*Minor`, `paymentAllocationIds`, `journalId`, dan bila kredit `receivableDocumentId`/policy metadata. Client membersihkan cart dan memakai allocation ids untuk menautkan bukti pembayaran bila ada.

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

Karena evidence lama bisa hilang pada data legacy, coverage scan harus dibaca sebelum mengartikan “tidak ada finding” sebagai bersih.


