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

