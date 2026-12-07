# `receivables-core` Implementation Plan

> **For agentic workers:** dokumen ini adalah executable implementation plan, bukan izin implementasi. Gunakan `executing-plans` hanya setelah Patrick/owner eksplisit memberi izin execution. Seluruh nomor migration di dokumen ini adalah **lane-local/provisional** dan wajib di-renumber oleh orchestrator saat integrasi.

**Goal:** membangun piutang per faktur yang exact, immutable, atomic dengan sale/payment/journal/audit, dapat dicicil lintas channel dan lokasi sesuai permission, serta menyediakan open-items exact untuk policy, reminder, accounting reconciliation, UI kasir, dan mobile backoffice.

**Architecture:** memakai exact-money primitives sebagai fondasi, menambahkan schema receivables additive di atas schema v13, memperluas sale/accounting yang ada tanpa membuat engine paralel, lalu membangun thin vertical slices backend → API → UI/browser evidence. Semua business facts bersifat append-only; koreksi memakai whole-document reversal.

**Tech stack:** Node.js TypeScript, SQLite `node:sqlite`, React/Vite client, `node:test`, browser QA harness existing, bigint canonical money minor scale 2.

**Source spec:** `docs/design/receivables-core-implementation-spec.md`

## 1. Sumber otoritas, precedence, dan baseline

### 1.1 Sumber yang dipakai

| Dokumen/kode | Peran dalam plan ini |
|---|---|
| `docs/design/receivables-core-implementation-spec.md` | Spec utama lifecycle, schema logical, API, UI, integration, acceptance criteria §21. |
| `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` | Owner decision accepted untuk scale numeric, control floor receivables, sequencing, paralelisasi, dan lane-local migration numbering. |
| `docs/design/exact-money-migration-plan.md` | Dependency exact-money primitives, canonical contract, compatibility, migration risk, test invariants. |
| `docs/specs/2026-12-03-customer-credit-policy.md` | Boundary customer master/policy/evaluation; customer-credit tidak membuat invoice/payment/journal. |
| `docs/specs/2026-12-03-accounting-core.md` | Boundary journal, posting rules, reversal-only correction, opening balance, backfill/cutover. |
| `src/db/schema.ts` + migration files v1-v13 | Current schema authority. Current `SCHEMA_VERSION` adalah **13**. |
| `src/customer-credit/*` | Current implementation service/policy contract. |
| `src/accounting/*` | Current journal/posting implementation and exact-money seams. |
| `src/payments.ts` | Current sale/payment posting path yang harus diperluas, bukan diduplikasi. |
| `src/receivable-reminders/*` | Current reminder engine/adapter yang harus consume exact projection read-only. |

### 1.2 Resolusi tension baseline

1. Spec receivables menyebut schema proposal `0013` dan upgrade dari v12 karena spec ditulis sebelum customer-credit masuk. Baseline aktual lane ini adalah schema v13 (`MIGRATION_0013` customer-credit). Karena itu plan ini memakai **v14 lane-local** untuk migration receivables pertama.
2. Nomor v14/v15+ di sini **bukan final**. Orchestrator wajib memeriksa `main` saat implementation dimulai dan renumber bila lane lain sudah masuk.
3. Spec §10.2 yang lama menyatakan canonical scale belum final sudah diselesaikan ADR 0014: money minor scale 2/sen, quantity scale 6, percent/rate fractional scale 6. Jangan membuka ulang gate itu.
4. `customer-credit-policy` dan `accounting-core` sudah memiliki implementation di current tree, meskipun capability map lama masih bersifat historis. Plan ini mengintegrasikan implementation yang ada, bukan membangun modul paralel.
5. `src/lib/exact-number.ts`, `src/lib/sqlite-bigint.ts`, dan journal exact-minor sudah ada, tetapi exact-money global migration belum selesai. Receivables boleh mulai hanya setelah handoff foundation minimum di §3 terpenuhi; full global migration tidak harus selesai.

## 2. Global constraints

Setiap task mengikat constraints berikut walau tidak diulang verbatim:

- Tidak ada money `REAL` atau float arithmetic baru. Money baru memakai `bigint` domain, SQLite `INTEGER`, dan decimal integer string di API/canonical JSON.
- Canonical IDR money minor scale adalah **2/sen**; quantity scale **6**; percent/rate fractional scale **6** kecuali representasi existing yang didokumentasikan seperti tax basis points.
- Invoice, allocation, tender, payment document, journal, dan audit facts immutable setelah posted. Tidak ada UPDATE/DELETE business facts; correction memakai reversal/correction facts.
- Tidak ada piutang manual bebas di V1. `source_type` hanya `sale` atau `opening_balance`.
- Outstanding selalu derived dan tidak boleh negatif.
- Satu transaction SQLite untuk business document + allocations/tenders + journal + audit + idempotency. Failure apa pun rollback total.
- Permission enforcement server-side. UI hanya affordance, bukan kontrol.
- Risk exposure customer global across locations; `origin_location_id` invoice immutable.
- Backdating ekonomis hanya lewat `received_at` business date; `recorded_at` server UTC immutable. Journal payment memakai `received_at` hanya melalui narrow accounting guard yang owner-approved.
- Reminder hanya read-only consumer atas projection receivables; reminder tidak memutasi piutang/payment.
- Deposit customer, write-off/potongan pelunasan, retur/potong piutang, manual free-form invoice, partial edit/delete payment/allocation, production import UI, dan sale cancellation penuh setelah payment berada di luar V1.
- Implementation runtime/schema serial. Docs-only review/research boleh paralel. Jika owner nanti mengizinkan implementation subagents, hanya satu writing implementation subagent per task pada satu waktu.
- Verifikasi default `npm run verify`; UI/browser acceptance juga memakai `npm run test:browser` atau harness turunannya yang dicatat sebagai evidence.

## 3. Dependency graph

```text
ADR 0014 decisions (accepted)
  │
  ▼
Exact-money foundation handoff
  ├─ exact decimal/money primitives dan canonical parser/serializer stabil
  ├─ bigint-safe SQLite read/write pattern stabil
  ├─ scale 2/6/6 terdokumentasi sebagai kontrak implementation
  ├─ compatibility rules untuk legacy sale/API/idempotency cukup jelas
  └─ tidak ada representasi money paralel yang sedang berubah di lane lain
  │
  ▼
T1 schema foundation v14 lane-local
  ├─ payment channel metadata + customer_credit seed
  ├─ sale financing linkage/exact fields yang belum disediakan exact-money lane
  ├─ receivable facts, immutable triggers, derived views, reminder projection
  ├─ sale posting rule v-next dengan originLocationId AR
  └─ receivable_payment/reversal posting rules
  │
  ├─► T2 exact domain primitives + customer counterparty/exposure bridge
  │     │
  │     ├─► T3 credit sale atomic service backend
  │     │     │
  │     │     └─► T4 credit sale HTTP/API contract
  │     │           │
  │     │           └─► T12 kasir UI credit-sale slice
  │     │
  │     ├─► T5 read models/open items/exposure/detail endpoints
  │     │     │
  │     │     └─► T13 piutang UI list/detail/payment slice
  │     │
  │     └─► T6 payment posting core backend
  │           │
  │           ├─► T7 payment API operational policy/backdate/approval hardening
  │           │     │
  │           │     └─► T13 piutang UI payment mobile/backoffice
  │           │
  │           ├─► T8 whole-payment reversal
  │           │     │
  │           │     └─► T13 piutang UI reversal confirmation
  │           │
  │           └─► T9 cash drawer/accounting reconciliation hardening
  │
  ├─► T10 reminder exact adapter/regression
  │
  └─► T11 opening-balance internal contract/readiness
        │
        └─► T14 final acceptance matrix + browser evidence + verify hardening
```

Catatan dependency penting:

- T1 adalah satu migration foundation besar tetapi cohesive; task setelahnya vertical dan tidak menambah schema kecuali orchestrator memutuskan split integration fixup.
- T3/T6/T8 adalah financial write paths dan harus serial penuh.
- T10 dapat disiapkan setelah T1, tetapi final regression membutuhkan data dari T3/T6/T8.
- T12/T13 adalah UI slices terakhir karena harus memakai API/states nyata, bukan fixture khayalan.
- T14 bukan implementation feature baru; ia membuktikan seluruh acceptance criteria §21.

## 4. Provisional migration numbering

> **WARNING — lane-local/non-final:** nomor berikut valid hanya di branch implementation receivables. Orchestrator wajib renumber terhadap `main` saat integration. Lane tidak boleh merge/push/deploy dengan asumsi nomor ini final. Jika exact-money/refund/stock-opname lane menambah migration lebih dulu, semua referensi v14+ di bawah berubah tanpa mengubah semantics.

| Lane-local version | Owner lane | Isi | Status |
|---|---|---|---|
| v14 | receivables-core | `MIGRATION_0014` foundation receivables: channel metadata/seed, sale linkage exact yang masih missing, receivable facts/views/triggers/indexes, posting rules sale v-next + receivable payment/reversal | Planned, non-final |
| v15+ | orchestrator/integration-only | Hanya bila integration exact-money atau migration lane lain memaksa split compatibility/fixup. Tidak boleh diasumsikan oleh task receivables. | Reserved, non-final |

### 4.1 Isi exact v14 yang direncanakan

`src/db/receivables-migration.ts` harus memuat satu migration atomic additive yang:

1. Menambah metadata `payment_channels`: `creates_receivable`, `usable_for_receivable_payment`, `usable_for_credit_sale`, `combination_policy_json` atau canonical equivalent yang sama semantics-nya.
2. Seed channel internal `customer_credit` dengan label manusia “Kredit/Piutang”, `creates_receivable=1`, `affects_cash_drawer=0`, `requires_bank=0`, `usable_for_receivable_payment=0`, `usable_for_credit_sale=1`. Channel ini bukan uang/drawer tender.
3. Menambah sale integration fields yang belum disediakan exact-money lane: minimal `customer_id`, `total_tendered_minor`, `total_financed_minor`, `change_minor` atau canonical equivalent yang disepakati di handoff. Jangan membuat kolom duplikat bila exact-money lane sudah menyediakan canonical equivalents dengan nama/semantics sama.
4. Membuat `receivable_documents`, `receivable_payment_documents`, `receivable_payment_tenders`, `receivable_payment_allocations`, `receivable_document_cancellations` sesuai spec §11 dengan penyesuaian baseline v13.
5. Membuat indexes customer/open/due/origin/source/idempotency dan unique constraints exactly-one reversal/cancellation.
6. Menormalkan primary key child rows secara valid untuk SQLite. SQL logical di spec menulis `id TEXT PRIMARY KEY` sekaligus `PRIMARY KEY (payment_document_id, line_no)` pada tender/allocation; SQLite tidak menerima dua primary key. Implementasi v14 memakai `PRIMARY KEY (payment_document_id, line_no)` dan `id TEXT NOT NULL UNIQUE` untuk tender/allocation. Ini koreksi mechanical, bukan perubahan semantics.
7. Membuat immutable triggers UPDATE/DELETE untuk semua business facts receivables.
8. Membuat `receivable_outstanding_derived` view dan `receivable_reminder_open_items` projection exact dengan semua derived status, termasuk paid/cancelled/outstanding nol untuk stale-outbox revalidation.
9. Membuat sale posting rule set v-next, bukan mengedit rule lines lama: `sale.asset.receivable` wajib dimensions `counterpartyType,counterpartyId,locationId,originLocationId`; rule lama menjadi superseded sesuai mechanism posting-rule versioning.
10. Seed active posting rule sets `receivable_payment` dan `receivable_payment_reversal` untuk slots cash/bank/clearing/receivable dengan dimensions exact dari spec §7.3.
11. Memastikan migration upgrade dari schema v13 berjalan dalam transaction migration existing; failure tidak setengah terapan dan `PRAGMA user_version` tidak maju.

## 5. Integration boundaries

### 5.1 Exact-money

- Receivables consume primitives dari `src/lib/exact-number.ts` dan pola `src/lib/sqlite-bigint.ts`; tidak menulis parser money sendiri kecuali wrapper tipis `src/receivables/types.ts`.
- API/canonical JSON tidak mengandung bigint mentah; semua money exact adalah decimal integer string.
- SQLite receivables menyimpan `*_minor INTEGER`; saat dibaca wajib bigint-safe lalu diserialisasi string.
- Quantity/rate sale origin tetap milik exact-money/sale lane. Receivables hanya memakai hasil sale due/financed/tender/change money exact; tidak mengubah qty/discount/tax semantics sendiri.
- Receivables tidak melakukan global cleansing legacy REAL. Compatibility fields sale lama hanya dipertahankan sesuai handoff exact-money.

### 5.2 Customer credit

- Receivables tidak membaca tabel policy mentah untuk menginterpretasikan ulang rule. Ia memakai exported service/policy contract dari `src/customer-credit/policy.ts` dan `src/customer-credit/service.ts`.
- Existing contract `evaluateCustomerCredit(db, actor, customerId, input, exposureAdapter?)` harus dipakai/diperluas tipis bila perlu. `exposureAdapter` diisi dari read model receivables global across locations.
- Public/manual evaluation route tetap memakai permission `customer.credit_evaluation.create`. Untuk posting sale credit, jangan mewajibkan kasir memiliki endpoint permission itu secara implisit dan jangan bypass authorization secara diam-diam. Buat helper internal customer-credit seperti `evaluateCustomerCreditForPosting` yang memakai resolution/evaluation/audit yang sama tetapi explicitly scoped ke posting yang sudah diautorisasi `sale.credit_create`; helper itu bukan route publik dan tidak mengubah master policy.
- Input/output current memakai canonical integer string; itu cocok sebagai wire/domain boundary meskipun storage receivables memakai INTEGER.
- Customer-credit perlu menyediakan/mengekspos resolution due-date effective untuk sale credit tanpa memberi kasir permission admin. Helper tetap di modul customer-credit dan tidak membuka endpoint publik baru.
- Counterparty accounting harus stable 1:1 dengan customer id. Receivables tidak membuat shadow counterparty. Sinkronisasi/backfill counterparty adalah integration task eksplisit karena current `customer-credit` belum menulis `accounting_counterparties`.
- Payment terhadap invoice customer inactive/archived tetap boleh; counterparty ledger tidak boleh dimatikan sedemikian rupa sehingga payment existing obligation gagal. Credit baru tetap mengikuti status/policy customer.

### 5.3 Accounting dan backdate guard

- Receivables tidak menulis `accounting_journal_entries/lines` langsung. Semua posting lewat `postBusinessDocument`.
- Sale credit memakai/perluas `buildSaleJournalLines` dan `postSaleAccountingJournal`; jangan membangun journal sale paralel.
- `postBusinessDocument` current menolak operational backdate kecuali `opening_balance` di `assertInput`. Receivables lane harus mengamend guard ini secara sempit untuk `receivable_payment` dan `receivable_payment_reversal` hanya setelah policy/approval backdate tervalidasi. Guard tidak berlaku ke source type lain.
- Bentuk guard yang executable: tambahkan optional field internal pada `BusinessDocumentJournalInput`, misalnya `economicBackdate?: { validatedBy: 'receivable-payment-policy'; policySnapshotHash: string; approvalId?: string }`. `postBusinessDocument` boleh mengizinkan `documentDate < today` hanya bila `sourceType` adalah `receivable_payment`/`receivable_payment_reversal` **dan** field itu ada dengan hash non-empty. Field tidak diekspos sebagai endpoint backdating bebas; ia hanya dapat dibuat service receivables setelah identity policy/approval validation.
- Payment reversal tidak memakai `reverseJournal` apa adanya karena settlement dimensions reversal harus memakai context reversal baru; AR dimensions tetap invoice/counterparty/origin.
- Missing account/rule/counterparty adalah hard failure dan rollback total.
- Opening invoice hanya visible sebagai open item setelah opening batch/journal linkage valid dan posted atomically.

### 5.4 Reminder

- `receivable_reminder_open_items` dimiliki receivables-core sebagai exact projection; reminder consume read-only.
- Adapter current `readOpenItems` masih membaca `original_amount`/`outstanding_amount` sebagai `Number`; harus dialihkan ke `original_amount_minor`/`outstanding_amount_minor` exact.
- Digest totals, priority sorting, message rendering, API digest, dan outbox evidence baru dihitung dari exact minor. Formatting presentation-only.
- `receivable_reminder_outbox_items.amount` legacy `REAL` adalah hutang exact-money migration. Receivables tidak menjadikannya truth dan tidak membuat representation paralel baru.
- Semantics bucket H-7/H-1/due-today/overdue, stale outbox `skipped_paid`/`skipped_cancelled`, status void/cancelled, dan location filter origin tidak berubah.

### 5.5 Approvals, permissions, audit

- Permission keys final memakai dot notation existing: `piutang.read`, `sale.credit_create`, `sale.credit_due_date.override`, `piutang.payment.create`, `piutang.payment.reverse`, `piutang.opening.import`, serta decision keys `approval.decide.sale.credit_create`, `approval.decide.piutang.payment.reverse`, `approval.decide.piutang.opening.import` bila approval-enabled.
- PIN session tidak default boleh `piutang.payment.create` sesuai ADR 0014.
- Approval transaction-bound memakai identity-access existing: exact payload hash, expiry, one-time consume, wrong attempts, actor/session/device/location validation, audit. Approval tidak mengubah master policy.
- Audit append-only minimal mencakup credit evaluation warn/block/override, due-date override, sale credit posted, payment posted/reversed, backdated `received_at`, opening import lifecycle, denied attempts, dan cross-location collection.

### 5.6 Cash drawer dan settlement

- Counter payment dengan channel cash-drawer wajib open session pada location+device actor; cash effect masuk expected cash. Backoffice tidak pernah masuk drawer.
- Cash change selalu outflow cash drawer bila outcome valid, termasuk bila tender sumber non-cash; bila tidak ada drawer/custody cash valid, overpayment reject.
- Non-cash settlement metadata boleh `unverified`; tidak boleh ditampilkan sebagai reconciled/verified.
- Tender rows immutable. Settlement evidence/reconciliation lane nanti menambah linkage terpisah, bukan mengedit tender asal.

## 6. Serial versus paralel

### Wajib serial

1. Migration SQLite/schema dan posting-rule seeds.
2. Exact domain financial invariants dan financial write paths sale/payment/reversal.
3. Accounting backdate guard amendment dan journal/drawer reconciliation.
4. Integration API permission/approval yang mengubah write contract.
5. Final verification dan browser evidence.
6. Satu writing implementation subagent per task bila owner nanti mengizinkan subagent; tidak ada parallel writers.

### Boleh paralel sebagai read-only/non-runtime work

- Adversarial review plan, test-vector review, security/permission matrix review.
- Penyiapan browser QA scenario draft yang tidak mengubah production schema/runtime.
- UI copy/flow review berdasarkan spec, tanpa implementasi runtime.
- Exact-money/refund/stock-opname planning docs yang tidak menyentuh shared schema.

### Tidak boleh paralel meskipun terlihat independen

- Dua migration lane apa pun terhadap `src/db/schema.ts`/migration numbering.
- Receivables payment write path bersamaan dengan refund/stock-opname financial write implementation.
- Reminder outbox exact migration tanpa koordinasi exact-money karena durable legacy `REAL` rows dan compatibility window.
- Perubahan customer counterparty mapping bersamaan dengan customer merge implementation tanpa orchestrator lock.

## 7. Task breakdown

Setiap task menggunakan TDD red-green-refactor: tulis failing test focused dulu, implement minimal, refactor, jalankan focused test lalu `npm run verify`, commit kecil. Tidak ada task yang boleh merge bila financial invariant/permission test dimock sedemikian rupa sehingga acceptance akhir tidak membuktikan server-side truth.

### Task 1 — Schema foundation v14 lane-local

**Files:**
- Create: `src/db/receivables-migration.ts`
- Modify: `src/db/schema.ts`
- Test: `tests/receivables-schema.test.ts`

**Dependencies:** exact-money foundation handoff §3; orchestrator schema lock.

**Interfaces produced:**
- `MIGRATION_0014` diekspor dan diterapkan setelah `MIGRATION_0013`.
- Tables/views logical dari §4.1 tersedia untuk service tasks.
- Active posting rule sets: sale v-next, `receivable_payment`, `receivable_payment_reversal`.

**Acceptance criteria:**
- [ ] Upgrade database bersih dari schema v13 ke v14 berhasil dan `PRAGMA user_version` menjadi 14 di lane-local test.
- [ ] Fresh database memiliki objects/constraints/indexes/triggers/views sesuai §4.1.
- [ ] Failure injection di tengah migration rollback atomic; tidak ada partial objects/user_version maju.
- [ ] Immutable triggers menolak UPDATE/DELETE pada receivable facts.
- [ ] `receivable_reminder_open_items` exists sejak migration, termasuk exact columns dan semua derived status.
- [ ] Tidak ada kolom money `REAL` baru.

**Verification:**
- [ ] `node --test tests/receivables-schema.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing schema tests untuk objects, constraints, triggers, views, seed channel, posting rules, dan failure atomicity.
- [ ] Implement `MIGRATION_0014` additive dalam satu migration string yang diimport `src/db/schema.ts`.
- [ ] Jalankan focused test sampai hijau, lalu `npm run verify`.
- [ ] Commit hanya schema migration + schema registration + focused tests.

### Task 2 — Exact receivable domain primitives dan customer/accounting bridge

**Files:**
- Create: `src/receivables/types.ts`, `src/receivables/allocation.ts`, `src/receivables/exposure.ts`
- Modify: `src/customer-credit/service.ts` hanya untuk helper integration tipis bila diperlukan
- Test: `tests/receivables-allocation.test.ts`, `tests/receivables-exposure.test.ts`

**Dependencies:** Task 1.

**Interfaces produced:**
- `type MoneyMinor = bigint` dan serializers/parsers receivables yang tidak menerima JSON number authoritative.
- `calculatePaymentTotals(input)` memvalidasi tender/change/allocation exact:
  - `sum(gross) - sum(change) = sum(allocations)`
  - allocation positive, total positive, no cross-customer allocation, no credit channel tender.
- `deriveOutstanding(initial, paymentAllocations, reversalAllocations, cancellation?)` sesuai formula spec.
- `openReceivablesForPolicy(db, customerId)` mengembalikan array `{ documentId, dueDate, outstandingAmountMinor }` canonical string untuk `evaluateCustomerCredit`.
- Counterparty bridge memastikan customer id memiliki active/stable row `accounting_counterparties` tanpa shadow duplicate.

**Acceptance criteria:**
- [ ] Owner vector arithmetic exact: tender/change/allocation tidak pernah memakai float.
- [ ] Allocation nol, negative, customer mismatch, channel `customer_credit`, over-allocation, dan outstanding negatif ditolak.
- [ ] Payment minus reversal menghasilkan outstanding exact; reversal restore outstanding tanpa mengedit facts.
- [ ] Open exposure global lintas origin location terbaca untuk policy adapter.
- [ ] Customer inactive dengan invoice open masih dapat di-post payment karena counterparty ledger tetap valid; credit baru tetap ditolak policy.
- [ ] Backfill/creation bridge counterparty idempotent dan tidak menghapus ledger lineage customer merged/inactive.

**Verification:**
- [ ] `node --test tests/receivables-allocation.test.ts tests/receivables-exposure.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis pure failing tests untuk semua test vectors arithmetic/edge di spec §16.2 yang relevan.
- [ ] Implement exact types/calculation/derivation tanpa database writes.
- [ ] Tulis failing integration tests exposure/counterparty.
- [ ] Implement bridge minimal di service boundary yang benar.
- [ ] Run verification dan commit.

### Task 3 — Credit sale atomic service backend

**Files:**
- Create: `src/receivables/sale-credit.ts`
- Modify: `src/payments.ts`, `src/accounting/sale-posting.ts`, `src/accounting/posting-rules.ts`
- Test: `tests/receivables-sale-credit.test.ts`, `tests/accounting-sale-integration.test.ts` bila perlu diperluas

**Dependencies:** Tasks 1-2.

**Interfaces consumed:**
- `evaluateCustomerCreditForPosting` atau equivalent internal seam dari §5.2, plus exposure adapter dari Task 2.
- `postBusinessDocument` accounting existing.
- `buildSaleJournalLines` existing yang diperluas, bukan digandakan.

**Interfaces produced:**
- Sale posting path mendukung financing channel `customer_credit` atomic dan mengembalikan/menulis `receivableDocumentId`, `totalTenderedMinor`, `totalFinancedMinor`, `changeMinor`, `journalId`, `policySnapshotHash`.
- `postSaleAccountingJournal` diperluas untuk menerima optional `businessWrite?: (journalId: string) => void` atau equivalent sehingga invoice insert memakai journal id final dalam transaction sama.

**Acceptance criteria:**
- [ ] Sale cash/mixed/full credit membuat sale document, inventory movements, payment allocation facts, receivable invoice, policy snapshot/evaluation evidence, journal, audit, dan idempotency atomically.
- [ ] Owner vector Rp100.000 + cash Rp60.000 + credit Rp50.000 menghasilkan change Rp10.000, financed/outstanding Rp50.000, journal balanced.
- [ ] Full credit sale tanpa tender uang valid; `buildSaleJournalLines` mengizinkan tenders kosong hanya bila `financed == saleDue`.
- [ ] `financed <= sale_due`, `net_tender + financed = sale_due`, `cash_change >= 0`; financing tidak dihitung sebagai uang masuk/drawer.
- [ ] Financing allocation rows existing tetap ditulis dengan channel `customer_credit` untuk lineage, tetapi tidak dilookup sebagai custody uang.
- [ ] Policy equality inklusif: equal limit boleh; one minor above enforce sesuai action.
- [ ] Decision blocked tanpa approval valid rollback total; warned tercatat; approval override valid/consume exactly-once atomic.
- [ ] Missing AR posting rule/account/counterparty rollback total; tidak ada partial sale/invoice/journal.
- [ ] Idempotency replay mengembalikan sale+invoice yang sama; key sama payload beda conflict.
- [ ] Object yang disimpan ke `posting_requests.result_json` dan response service tidak mengandung bigint mentah; money exact diserialisasi canonical decimal string sebelum JSON boundary.

**Verification:**
- [ ] `node --test tests/receivables-sale-credit.test.ts`
- [ ] `node --test tests/accounting-sale-integration.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing service tests untuk cash/mixed/full credit, policy decisions, approval, journal rollback, idempotency.
- [ ] Refactor exact sale totals untuk mempartisi monetary vs financing payments dan menghitung owner formula exact.
- [ ] Perluas sale posting/accounting path minimum; jangan duplikasi inventory/posting engine.
- [ ] Integrate policy evaluation dalam `BEGIN IMMEDIATE`/outer transaction existing `transacted` sehingga race-free.
- [ ] Insert receivable document melalui journal `businessWrite` atau equivalent atomic seam.
- [ ] Run tests/verify dan commit.

### Task 4 — Credit sale HTTP/API contract dan permission hardening

**Files:**
- Modify: `src/server/http.ts` atau ekstrak ke `src/server/receivables-routes.ts` bila ukuran mengharuskan
- Modify: `src/identity/permission-registry.ts`
- Test: `tests/receivables-sale-api.test.ts`, `tests/receivables-permissions.test.ts`

**Dependencies:** Task 3.

**Interfaces produced:**
- `POST /api/sales` menerima exact credit extension dari spec §14.1 tanpa memecah client tunai lama.
- Permission keys `sale.credit_create` dan `sale.credit_due_date.override` aktif di registry/route mapping.

**Acceptance criteria:**
- [ ] `credit` wajib bila channel creates receivable dan dilarang bila tidak ada financing.
- [ ] Legacy number sale shape existing tetap kompatibel untuk cash-only; mixed legacy+exact conflicting ditolak.
- [ ] Financing multi-customer dalam satu sale ditolak; satu sale maksimum satu invoice.
- [ ] Due-date default lineage customer→tier→global bekerja; override memerlukan permission dan reason sesuai policy.
- [ ] Server-side negative tests: `sale.create` saja tidak cukup untuk credit; permission override due date dan customer/credit evaluation ditegakkan server-side.
- [ ] Error taxonomy membedakan validation, forbidden, customer missing/inactive/disabled, policy warn/block, approval invalid/expired/mismatch, channel invalid, drawer missing, accounting mapping missing, idempotency conflict.
- [ ] Response memuat field exact dan policy snapshot hash yang dibutuhkan UI.

**Verification:**
- [ ] `node --test tests/receivables-sale-api.test.ts tests/receivables-permissions.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing HTTP tests positive/negative permission dan payload compatibility.
- [ ] Tambah permission registry/route wiring minimal.
- [ ] Implement request parsing/validation server-side dan error mapping tanpa leak sensitive detail.
- [ ] Run verification dan commit.

### Task 5 — Open items, exposure, invoice/payment detail read endpoints

**Files:**
- Create: `src/receivables/read-models.ts`, `src/server/receivables-routes.ts` bila belum ada
- Modify: `src/server/http.ts`, `src/identity/permission-registry.ts`
- Test: `tests/receivables-read-models.test.ts`, `tests/receivables-read-api.test.ts`

**Dependencies:** Tasks 1-4.

**Interfaces produced:**
- `GET /api/piutang/open-items`
- `GET /api/piutang/customers/:customerId/exposure`
- `GET /api/piutang/documents/:id`
- `GET /api/piutang/payments/:id` meski payment detail awal boleh kosong sampai Task 6 bila endpoint shape sudah stabil.

**Acceptance criteria:**
- [ ] Open items exact menampilkan document/due date, original/initial/outstanding minor, days overdue exact, origin location, source type, derived status, last payment date.
- [ ] Derived status precedence benar: cancelled > paid > partial > open; `void` reserved dan tidak dihasilkan V1.
- [ ] Exposure customer global across locations, tidak terbatas location kasir, tetapi read visibility tetap permission/location scoped.
- [ ] Detail invoice menunjukkan sale/opening refs, allocations/reversals/cancellation facts, journal link, actor/location/device, policy snapshot hanya sesuai permission.
- [ ] Cross-location read tidak leak invoice/detail kepada actor tanpa scope sah.
- [ ] Semua amounts keluar sebagai string integer minor; tidak ada raw JSON number untuk exact money.

**Verification:**
- [ ] `node --test tests/receivables-read-models.test.ts tests/receivables-read-api.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing read-model tests dari fixture invoices/payments/reversals/cancellations.
- [ ] Implement query helpers dari views/facts, bukan stored outstanding mutable.
- [ ] Tulis API permission/location negative tests.
- [ ] Implement routes/serializers.
- [ ] Run verification dan commit.

### Task 6 — Payment posting core backend: counter dan shared allocation/journal

**Files:**
- Create: `src/receivables/receivable-service.ts`, `src/receivables/payment-journal.ts`
- Modify: `src/receivables/allocation.ts` bila invariant perlu diperdalam
- Test: `tests/receivables-payment.test.ts`, `tests/receivables-concurrency.test.ts`

**Dependencies:** Tasks 1-5.

**Interfaces produced:**
- `postReceivablePayment(db, input, actorContext)` memposting payment document + tender + allocations + journal + audit + idempotency atomically.
- Input internal memakai bigint; API boundary baru melakukan parse string→bigint.
- Output berisi payment id/no, journal id, post-commit outstanding per invoice, replay flag.

**Acceptance criteria:**
- [ ] Partial payment satu invoice dan payment kedua melunasi tepat nol.
- [ ] Multi-invoice payment lintas origin location untuk customer sama valid; AR lines memakai origin invoice masing-masing.
- [ ] Counter cash masuk expected cash; shared facts/journal tidak bergantung pada context tertentu sehingga backoffice dapat dilapis di Task 7.
- [ ] Overpayment counter valid sebagai `cash_change` hanya bila open drawer/custody cash valid; `deposit` ditolak V1.
- [ ] Backoffice payment belum diaktifkan pada task ini; validasi context menolak/fail-closed sampai owner gate G5 diputuskan dan Task 7 mengimplementasikan keputusan itu.
- [ ] Server menghitung ulang tender/change/allocation dan menolak inconsistent client payload.
- [ ] Allocation melebihi outstanding, customer lain, total nol, atau credit channel sebagai tender ditolak atomic.
- [ ] Payment sequence memakai serializing transaction `BEGIN IMMEDIATE`/existing `transacted`; dua payment concurrent tidak dapat melebihi outstanding.
- [ ] Idempotency replay payload sama mengembalikan payment sama; key sama payload beda conflict.
- [ ] Journal balanced: Dr asset net tender, Cr AR allocation, dimensions settlement vs origin exact.

**Verification:**
- [ ] `node --test tests/receivables-payment.test.ts`
- [ ] `node --test tests/receivables-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing service tests untuk test vectors payment spec §16.2.
- [ ] Implement journal line builder payment di `payment-journal.ts`.
- [ ] Implement posting sequence exact dari spec §5.5 memakai `postBusinessDocument` + `businessWrite`.
- [ ] Tambah multi-process child tests mengikuti pola `tests/accounting-multiprocess-concurrency.test.ts`.
- [ ] Run verification dan commit.

### Task 7 — Backoffice payment activation, payment API, operational policy, backdate, approval evidence

**Files:**
- Modify: `src/server/receivables-routes.ts`, `src/server/http.ts`, `src/identity/permission-registry.ts`, `src/accounting/journal-service.ts`
- Create/Modify: policy helper identity yang sudah ada; jangan membuat policy engine paralel
- Test: `tests/receivables-payment-api.test.ts`, `tests/receivables-backdate-approval.test.ts`, `tests/receivables-permissions.test.ts`

**Dependencies:** Task 6 plus explicit owner decision untuk gate G5 sebelum backoffice non-cash diaktifkan. Counter/API/backdate work boleh dibangun, tetapi implementation berhenti pada acceptance backoffice non-cash bila G5 belum dijawab.

**Interfaces produced:**
- `POST /api/piutang/payments`
- Narrow accounting guard untuk source types `receivable_payment` dan `receivable_payment_reversal`.
- Payment policy snapshot shape sesuai spec §12 tersimpan di payment document.

**Acceptance criteria:**
- [ ] `piutang.payment.create` aktif dan ditegakkan server-side untuk counter/backoffice; tidak masuk default PIN session.
- [ ] `received_at` adalah business date valid, tidak future melampaui toleransi configured; `recorded_at` server timestamp tetap immutable.
- [ ] Backdate policy threshold/configured identity rule bekerja; threshold tidak hardcoded.
- [ ] Approval transaction-bound untuk backdate/reversal/action enabled memvalidasi exact payload, expiry, consume once, actor/session/device/location, dan wrong-attempt behavior.
- [ ] Narrow accounting guard hanya meloloskan `documentDate=received_at` untuk source receivable payment/reversal yang payload-nya membawa evidence valid; source lain tetap ditolak seperti current behavior.
- [ ] Denied/invalid attempt tidak menjadi financial document; audit denial/error ada.
- [ ] Audit membedakan `received_at` vs `recorded_at`, approval id, actor/device/session/location, remote/local, idempotency/correlation.
- [ ] Backoffice tidak menggunakan drawer channel atau expected cash. Behavior non-cash tanpa evidence persis mengikuti keputusan G5: bila owner menerima conservative default, posted `settlement_status='unverified'` dengan channel/bank/reference valid; bila owner menolak, request fail-closed dengan error/audit dan tidak membuat financial document.

**Verification:**
- [ ] `node --test tests/receivables-payment-api.test.ts tests/receivables-backdate-approval.test.ts tests/receivables-permissions.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing API/permission/backdate/approval tests, termasuk non-receivable backdate regression tetap ditolak.
- [ ] Amend `assertInput`/guard journal-service dengan source-specific validated pathway, bukan bypass umum.
- [ ] Implement payment policy evaluation evidence dan snapshot persistence.
- [ ] Implement routes/error taxonomy/idempotent response.
- [ ] Run verification dan commit.

### Task 8 — Whole-payment reversal

**Files:**
- Modify: `src/receivables/receivable-service.ts`, `src/receivables/payment-journal.ts`, `src/server/receivables-routes.ts`
- Test: `tests/receivables-reversal.test.ts`, `tests/receivables-concurrency.test.ts`

**Dependencies:** Tasks 6-7.

**Interfaces produced:**
- `POST /api/piutang/payments/:id/reverse`
- Internal reversal builder mirror net tender/allocation original.

**Acceptance criteria:**
- [ ] Reversal whole-document merestore outstanding exact tanpa mengedit invoice/payment/tender/allocation asal.
- [ ] Hanya satu reversal per payment; reversal-of-reversal atau double reversal ditolak.
- [ ] Reason wajib; `piutang.payment.reverse` dan approval policy amount/location ditegakkan server-side.
- [ ] Reversal allocation rows memakai positive amount + `allocation_type='reversal'`; sign effect derived dari parent kind.
- [ ] Reversal tenders mirror net tender asal dan user tidak dapat mengganti channel/amount bebas.
- [ ] Cash reversal memakai cash session reversal baru yang open pada actor location/device; journal settlement dimensions memakai context baru, AR dimensions tetap invoice origin.
- [ ] Backoffice reversal tetap tidak masuk drawer.
- [ ] Reversal payment yang settlement asal sudah memiliki evidence tidak menghapus evidence asal; reconciliation exception tetap visible bila perlu.
- [ ] Race payment reversal vs payment baru/cancellation tidak menghasilkan outstanding negatif atau double allocation.

**Verification:**
- [ ] `node --test tests/receivables-reversal.test.ts tests/receivables-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing reversal unit/service/API/concurrency tests.
- [ ] Implement mirror fact builder dan inverse journal lines melalui `postBusinessDocument` source `receivable_payment_reversal`.
- [ ] Implement route/permission/approval validation.
- [ ] Run verification dan commit.

### Task 9 — Cash drawer dan accounting reconciliation hardening

**Files:**
- Modify: `src/payments.ts` close drawer calculation atau extraction setara, `src/accounting/drawer-reconciliation.ts` bila perlu
- Test: `tests/receivables-drawer-reconciliation.test.ts`, `tests/accounting-drawer-reconciliation.test.ts`

**Dependencies:** Tasks 6-8.

**Acceptance criteria:**
- [ ] Expected cash memasukkan payment cash effect `gross-change` dan inverse reversal cash effect pada session reversal, bukan session historis payment asal.
- [ ] Backoffice payment/reversal tidak memengaruhi expected cash.
- [ ] Close drawer regression membandingkan operational expected cash dengan journal account `1000` per cash session; discrepancy actionable.
- [ ] Sale existing behavior tetap backwards compatible.
- [ ] Reconciliation per customer/origin AR dari operational facts ke journal balance exact.

**Verification:**
- [ ] `node --test tests/receivables-drawer-reconciliation.test.ts tests/accounting-drawer-reconciliation.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing drawer regression tests untuk payment, change, reversal, backoffice exclusion.
- [ ] Implement expected-cash read/write calculation exact dari immutable tender facts.
- [ ] Implement/extend reconciliation assertions.
- [ ] Run verification dan commit.

### Task 10 — Reminder exact projection adapter dan regression

**Files:**
- Modify: `src/receivable-reminders/types.ts`, `src/receivable-reminders/store.ts`, `src/receivable-reminders/engine.ts`, `src/receivable-reminders/service.ts`, `src/receivable-reminders/cli.ts` bila interface amount berubah
- Modify: `src/client/screens/piutang-model.ts` hanya untuk exact formatting boundary bila diperlukan
- Test: `tests/receivable-reminders-engine.test.ts`, `tests/receivable-reminders-service.test.ts`, `tests/receivables-reminder-integration.test.ts`

**Dependencies:** Tasks 1, 3, 6, 8. Exact-money coordination untuk durable outbox legacy.

**Acceptance criteria:**
- [ ] `readOpenItems` consume `*_minor` exact columns dengan bigint-safe reads; tidak ada `Number(row.*amount)` authoritative.
- [ ] `no_source` hilang bila projection exists; empty database menghasilkan empty digest/`skipped` semantics, bukan unavailable.
- [ ] Digest/open item amounts, bucket totals, priority sorting, messages, API digest, UI display, dan outbox evidence baru agree exactly.
- [ ] Due 10 Jan evaluated 11 Jan = 1 day overdue; H-7/H-1/due-today exact match existing engine.
- [ ] Paid/cancelled/outstanding-zero stale outbox menjadi `skipped_paid`/`skipped_cancelled` sesuai semantics existing.
- [ ] Opening original unknown muncul `NULL + original_amount_unknown=1` dan tidak crash reminder.
- [ ] Receivables tidak menulis reminder/outbox/follow-up state.

**Verification:**
- [ ] `node --test tests/receivable-reminders-engine.test.ts tests/receivable-reminders-service.test.ts tests/receivables-reminder-integration.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing adapter/integration tests dengan fixture receivables nyata.
- [ ] Ubah reminder money boundary ke exact minor canonical strings/bigint internal sesuai design minimum.
- [ ] Pertahankan bucket/status/snooze/location semantics existing.
- [ ] Koordinasikan legacy outbox amount sesuai exact-money handoff; jangan menjadikannya truth.
- [ ] Run verification dan commit.

### Task 11 — Opening-balance internal contract readiness

**Files:**
- Create: `src/receivables/opening-balance.ts`
- Modify: `src/accounting/cutover.ts` atau migration-cutover seam existing hanya melalui boundary yang sudah ada
- Test: `tests/receivables-opening-balance.test.ts`

**Dependencies:** Tasks 1-5.

**Interfaces produced:**
- `createOpeningReceivablesForApprovedBatch(...)` internal service contract; bukan public production import UI.
- Input per document memakai customer, external/original document number, document date, due date, initial outstanding, origin location, evidence ref, opening batch id/line no, original amount nullable/unknown flag.

**Acceptance criteria:**
- [ ] Opening invoice per dokumen terhubung ke `accounting_opening_balance_batches/lines` dan journal batch.
- [ ] AR opening lines debit `1100` dengan dimensions counterparty + origin location; offset batch ke `3900` balanced.
- [ ] Original amount unknown disimpan nullable + unknown flag; tidak dipalsukan sebagai sisa tanpa penanda.
- [ ] Opening invoice tidak readable sebagai open item sebelum batch posted/linkage valid.
- [ ] Import dry-run/checksum/count/idempotency/audit contract terdokumentasi dalam types dan service validation meskipun production UI deferred.
- [ ] Direct DB write di luar posting/import service ditolak oleh service boundary/tests.

**Verification:**
- [ ] `node --test tests/receivables-opening-balance.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing fixtures approved batch dengan complete dan unknown original evidence.
- [ ] Implement internal service validation/linkage atomically dengan accounting opening posting flow.
- [ ] Tambah negative tests missing evidence/batch/journal/customer.
- [ ] Run verification dan commit.

### Task 12 — Kasir UI credit-sale vertical slice

**Files:**
- Modify: `src/client/screens/KasirScreen.tsx`, `src/client/screens/kasir-model.ts`, `src/client/api.ts`, `src/client/types.ts`, `src/client/format.ts`
- Create/Modify: customer selector/credit panel components kecil di bawah `src/client/screens/`
- Test: `tests/client-kasir-credit-model.test.ts`, browser evidence in Task 14

**Dependencies:** Tasks 4-5.

**Acceptance criteria:**
- [ ] Channel credit tampil sebagai “Kredit / membuat piutang — bukan uang masuk”, visually distinct dari cash/QRIS.
- [ ] Customer selector wajib saat credit; credit-enabled/hold/exposure global/warning/block reason tampil dalam bahasa aman.
- [ ] Due date final dan lineage global/tier/customer/override terlihat sebelum posting; override hanya enabled sesuai permission dan reason jelas.
- [ ] Warn tidak menghalangi tetapi jelas tercatat; block menawarkan request approval bila tersedia dengan context payload tepat.
- [ ] Receipt/result memisahkan uang diterima, financed amount, dan change.
- [ ] Form tidak menggunakan JS number authoritative untuk money/quantity exact; input tetap decimal text sampai API contract.
- [ ] State hidden/disabled UI bukan satu-satunya enforcement; negative server tests tetap dari Task 4.

**Verification:**
- [ ] `node --test tests/client-kasir-credit-model.test.ts`
- [ ] `npm run verify`
- [ ] Browser interaction smoke manual/automated awal; final evidence formal di Task 14.

**Steps:**
- [ ] Tulis failing client model tests untuk financing arithmetic display/state machine.
- [ ] Implement exact input/display model dan API client types.
- [ ] Implement UI flow minimum tanpa redesign visual besar; ikuti existing Kasir patterns.
- [ ] Run verification dan commit.

### Task 13 — Piutang UI open-items, payment, detail, reversal mobile/backoffice

**Files:**
- Modify: `src/client/screens/PiutangScreen.tsx`, `src/client/screens/piutang-model.ts`, `src/client/piutang-api.ts`, `src/client/types.ts`, `src/client/format.ts`
- Create: komponen/form kecil yang diperlukan di `src/client/screens/`
- Test: `tests/client-piutang-model.test.ts`, browser evidence in Task 14

**Dependencies:** Tasks 5, 7, 8, 10.

**Acceptance criteria:**
- [ ] `PiutangScreen` berkembang dari reminder-only menjadi open items + payment tanpa menghilangkan reminder states honest yang masih relevan.
- [ ] List menampilkan invoice no, customer, due date, days overdue, outstanding exact, origin location, status, last payment tanpa hover-only information.
- [ ] Payment form mobile-first tanpa horizontal scroll untuk aksi inti: customer, invoices, allocations, tender/channel, received_at, counter/backoffice, submit.
- [ ] Counter vs backoffice explainer eksplisit dan dampak drawer jelas.
- [ ] Detail invoice drill-down ke source evidence, payment history, journal ref, actor/location/device sesuai permission.
- [ ] Reversal ada di detail payment, reason wajib, konfirmasi jelas, permission-gated.
- [ ] Tidak ada tombol “tandai lunas”, edit outstanding, delete invoice/payment, atau deposit fake.
- [ ] Sensitive hold/internal notes tidak bocor ke kasir tanpa permission.

**Verification:**
- [ ] `node --test tests/client-piutang-model.test.ts`
- [ ] `npm run verify`
- [ ] Browser interaction smoke manual/automated awal; final evidence formal di Task 14.

**Steps:**
- [ ] Tulis failing client model tests untuk open item derivation display, payment allocation validation, reversal confirmation state.
- [ ] Implement API client/types exact string money.
- [ ] Implement screen sections/forms incrementally mengikuti existing patterns.
- [ ] Run verification dan commit.

### Task 14 — Final acceptance matrix, browser evidence, dan verify hardening

**Files:**
- Modify: `tests/browser-qa/run.ts` dan helper browser QA terkait
- Create/Modify: browser fixtures/artifacts paths under existing browser QA evidence convention
- Test: seluruh test receivables/accounting/reminder/customer-credit yang terdampak

**Dependencies:** Tasks 1-13.

**Acceptance criteria:**
- [ ] Browser evidence desktop kasir: cash/mixed/full credit sale, warning/block/approval state, due-date visibility/override affordance, financed/change receipt.
- [ ] Browser evidence counter payment dan mobile backoffice payment, termasuk overpayment/change atau rejection state yang aman.
- [ ] Browser evidence invoice detail/payment detail/reversal confirmation.
- [ ] Browser evidence reminder source available/non-empty after fixture posting.
- [ ] Anti-slip/console/accessibility checks existing tidak regresi; keyboard/focus evidence untuk aksi inti bila harness mendukung.
- [ ] Full `npm run verify` hijau tanpa skip/mocked permission/journal pada acceptance akhir.
- [ ] Matrix §8 di dokumen ini ditandai lengkap oleh implementation report, dengan link test/browser artifact per row.

**Verification:**
- [ ] `npm run test:browser`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis browser scenario/selectors/fixtures nyata; jangan screenshot halaman kosong sebagai bukti.
- [ ] Jalankan browser harness dan perbaiki defect UI/API yang ditemukan melalui task fix TDD terpisah.
- [ ] Jalankan full verify.
- [ ] Commit browser QA harness/test evidence code; artifact besar mengikuti convention repo dan tidak memasukkan secrets.

## 8. Mapping exhaustive acceptance criteria spec §21

| Spec §21 acceptance criterion | Tasks yang membangun | Verifikasi utama |
|---|---|---|
| “credit sale cash/mixed/full membuat invoice, journal, inventory movement, payment allocation, policy snapshot, dan audit atomically” | T1-T4, browser T12/T14 | `tests/receivables-sale-credit.test.ts`, `tests/receivables-sale-api.test.ts`, accounting integration tests, browser desktop kasir |
| “open items exact menunjukkan due date, outstanding, days overdue, origin location, dan derived status” | T1, T5, T13 | `tests/receivables-read-models.test.ts`, `tests/receivables-read-api.test.ts`, `tests/client-piutang-model.test.ts`, browser open-items evidence |
| “payment counter/backoffice memenuhi drawer, settlement, allocation, overpayment, backdate, permission, approval, audit, dan journal rules” | T6-T7, T9, T13 | `tests/receivables-payment.test.ts`, `tests/receivables-payment-api.test.ts`, `tests/receivables-backdate-approval.test.ts`, `tests/receivables-drawer-reconciliation.test.ts`, permission/audit tests, browser payment evidence |
| “payment reversal whole-document merestore outstanding dengan journal reversal terlink, tanpa mengedit facts asal” | T8, T13 | `tests/receivables-reversal.test.ts`, concurrency regression, browser reversal confirmation |
| “opening-balance invoice dapat direpresentasikan per dokumen dan terhubung ke batch/journal/evidence” | T1, T11 | `tests/receivables-opening-balance.test.ts`, opening batch/journal reconciliation assertions |
| “`receivable_reminder_open_items` ada sebagai exact projection sehingga reminder tidak lagi `no_source`; adapter consume `*_minor`, dan bucket/paid/cancelled semantics cocok dengan engine merged” | T1, T10, T13/T14 evidence | `tests/receivables-reminder-integration.test.ts`, reminder engine/service regressions, browser reminder evidence |
| “concurrency/idempotency/multi-process tests membuktikan tidak ada double allocation atau limit race” | T3, T6-T8 | `tests/receivables-concurrency.test.ts` dengan child-process nyata; idempotency tests sale/payment/reversal |
| “permission negative tests membuktikan server-side enforcement, bukan hidden UI cosmetic” | T4-T8, T12-T13 | `tests/receivables-permissions.test.ts`, API negative tests per route/action; UI hanya evidence affordance |
| “money tests membuktikan exact integer minor pada canonical scale owner-approved, no float drift, no REAL baru, serta tidak ada factor-100 mismatch antara policy/receivables/journal/reminder” | T1-T10 | schema static guard, allocation/sale/payment/journal/reminder exact tests, `tests/sqlite-bigint.test.ts` + new receivables exact round-trip tests |
| “UI/browser evidence mencakup kasir desktop dan mobile backoffice/collection” | T12-T14 | `npm run test:browser` artifacts desktop/mobile sesuai scenario T14 |
| “migration v-next upgrade dari schema v12 sukses, rollback/failure atomic, dan `npm run verify` hijau” — **baseline-corrected menjadi v13→v14 lane-local** | T1, T14 | `tests/receivables-schema.test.ts` upgrade/failure atomicity; final `npm run verify` |

Catatan koreksi baseline: baris terakhir spec menyebut v12 karena spec ditulis sebelum schema v13 merged. Implementation tidak boleh menurunkan baseline; test wajib upgrade dari current schema v13 ke lane-local v14.

## 9. Remaining owner gates yang benar-benar masih terbuka

ADR 0014 sudah memutuskan control-floor receivables berikut, sehingga **jangan dibuka ulang**: whole-payment reversal V1, code channel `customer_credit`, PIN tidak default untuk `piutang.payment.create`, AR `originLocationId`, exact-minor primary reminder, narrow accounting backdate guard, receivables owns reminder projection, sale cancellation deferred/blocked after payment, money scale 2, quantity scale 6, percent/rate scale 6.

Gerbang yang masih terbuka dan relevan:

| Gate | Status | Dampak pada plan | Rekomendasi conservative sementara |
|---|---|---|---|
| Backoffice non-cash tanpa evidence bank/external settlement | **Open owner gate** | Menentukan apakah backoffice non-cash boleh posted sebagai `unverified` atau harus block. UI/API final tidak boleh mengklaim verified apa pun keputusannya. | Boleh posted sebagai pencatatan murni `settlement_status='unverified'` dengan settlement reference/status jelas; tidak pernah tampil reconciled/verified. |
| Exact-money legacy policy threshold migration/versioning | **Open cross-lane owner gate** | Tidak menghalangi schema/domain greenfield v14, tetapi menghalangi migrasi semantic legacy scale-0-like policy/approval values dan compatibility final. | Version explicit atau migrate dengan owner-approved transformation; jangan factor-100 implisit. |
| Exact-money API compatibility window dan posting idempotency compatibility saat wire shape number→string berubah | **Open cross-lane owner gate** | Mempengaruhi berapa lama legacy sale numeric fields harus diterima dan perilaku replay/conflict lintas deploy. | Exact fields wajib untuk credit baru; legacy cash-only tetap compatibility sementara; conflicting mixed input ditolak sampai owner menetapkan window. |
| Exact-money migration execution mode/rollback acceptance/legacy cleansing | **Open cross-lane owner gate untuk full migration** | Tidak menghalangi receivables V1 karena ADR menyatakan full global migration tidak harus selesai, tetapi menghalangi production exact-money schema cleansing global. | Rehearsal dari production-like backup, explicit maintenance action, backup-restore-only rollback bila owner menerima. |
| Formatting/display semantics IDR scale 2 (dua desimal vs hide trailing `,00`) | **Open product/owner polish gate** | Tidak menghalangi backend/API; mempengaruhi final copy/display consistency UI. | Accounting tetap dua desimal; cashier/retail boleh hide trailing `,00` hanya bila owner/product menyetujui pola itu. |

### Gates spec §19 yang tidak lagi dianggap open di plan ini

| Spec gate | Alasan tidak diulang sebagai owner gate |
|---|---|
| G1 whole-payment reversal | ADR 0014 accepted masuk V1. |
| G2 channel `customer_credit` | ADR 0014 accepted. |
| G3 permission dot notation | Current permission registry dan tension spec sudah mengharuskan dot notation; ini implementation constraint, bukan produk gate. |
| G4 PIN `piutang.payment.create` | ADR 0014 accepted default tidak. |
| G6 original amount opening unknown | Accounting owner final clean cutover sudah memutuskan evidence hilang tidak boleh dipalsukan; nullable + unknown flag adalah consequence, bukan pilihan produk baru. |
| G7 rejected overpayment attempt sebagai financial document | Spec §11.2 sudah menetapkan conservative implementation: denied posting tidak menjadi financial document; audit cukup. Tidak ada keputusan produk tambahan yang dibutuhkan. |
| G8 AR dimension rule migration | ADR 0014 accepted `originLocationId`. |
| G9 reminder exact boundary/compatibility | ADR 0014 accepted exact minor primary contract. Compatibility window tetap cross-lane exact-money gate, dicatat terpisah. |
| G10 sale cancellation penuh | ADR 0014 accepted deferred/diblokir setelah payment. |
| G11 accounting backdate guard | ADR 0014 accepted narrow guard. |
| G12/G13 canonical scales | ADR 0014 accepted scale 2/6/6. |
| G14 ownership reminder projection | ADR 0014 accepted receivables-core owns projection. |

### Technical decisions yang bukan owner gates tetapi harus dibekukan saat execution

- Mekanisme race-free SQLite (`BEGIN IMMEDIATE` existing `transacted` versus exposure lock table) boleh dipilih implementation selama multi-process invariant terbukti.
- Format nomor dokumen manusia (`AR-...`/`PTG-...`) selama immutable, unique, dan bukan truth finansial.
- Desain visual final selama requirements aksesibilitas/mobile/anti-ambiguity terpenuhi.
- Apakah exact sale canonical columns ditambahkan exact-money lane atau v14 receivables, berdasarkan handoff; jangan membuat representasi paralel/duplikat.
- Exact compatibility shim reminder/outbox legacy, mengikuti exact-money lane dan owner compatibility window.

## 10. Risks dan mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Migration number collision dengan lane lain | High | v14 hanya lane-local; orchestrator renumber; schema lock serial. |
| Representasi exact money paralel antara exact-money dan receivables | High | Handoff contract §3; hanya tambah missing columns; static guard no new REAL/factor-100. |
| Policy race pada concurrent credit sale | High | `BEGIN IMMEDIATE`/serializing transaction + multi-process tests; tidak read-then-write tanpa lock. |
| Backdate guard terlalu longgar | High | Amend source-specific hanya untuk receivable payment/reversal setelah identity policy/approval; regression source lain tetap ditolak. |
| Customer counterparty drift | High | Stable id 1:1, backfill/creation idempotent, no shadow counterparty, reconciliation tests. |
| Drawer reconciliation silently misses payment/reversal | High | Derive expected cash dari immutable tender facts and compare journal `1000` per session. |
| UI misleading credit as money tender | Medium | Explicit copy/visual separation and receipt split; anti-slop/browser review. |
| Browser evidence shallow/happy-path only | Medium | Scenario matrix includes warning/block/approval, mobile backoffice, reversal, reminder state. |

## 11. Execution checkpoints

### Checkpoint A — foundation ready (after Tasks 1-2)

- [ ] Migration v13→v14 lane-local clean/atomic.
- [ ] Exact primitives/exposure/counterparty bridge green.
- [ ] No schema/runtime lane lain aktif.
- [ ] Owner/orchestrator review before financial write paths.

### Checkpoint B — financial write core (after Tasks 3-8)

- [ ] Credit sale/payment/reversal backend + API green.
- [ ] Multi-process concurrency and permission negative tests green.
- [ ] Journal/audit/idempotency atomicity proven.
- [ ] Owner/orchestrator review before UI.

### Checkpoint C — integrations (after Tasks 9-11)

- [ ] Drawer reconciliation green.
- [ ] Reminder exact adapter regression green.
- [ ] Opening balance contract green.
- [ ] No known financial invariant gaps before UI/browser evidence.

### Checkpoint D — complete (after Tasks 12-14)

- [ ] UI desktop/mobile implemented.
- [ ] Browser artifacts cover acceptance matrix.
- [ ] `npm run verify` and `npm run test:browser` green.
- [ ] Implementation report maps every §21 row to concrete evidence.
- [ ] Patrick ownership gate review before merge/integration.

## 12. Docs-only lane validation performed saat plan ditulis

Structural self-review docs-only sudah dilakukan terhadap file ini dengan hasil:

- Tujuh output wajib user ada: dependency graph, task breakdown dengan acceptance/verification, provisional v14 warning, mapping §21, integration boundaries, serial/paralel, dan remaining owner gates.
- Semua 11 acceptance criteria spec §21 terpetakan pada task/verification; baseline migration pada row terakhir dikoreksi eksplisit dari stale v12 menjadi v13→v14 lane-local.
- Ada 14 task; setiap task memiliki files, dependencies, acceptance criteria, verification, dan steps.
- Tidak ada placeholder `TBD`/`TODO`; markdown fence balanced; heuristic table-pipe consistency pass.
- Review adversarial internal menemukan dan memperbaiki tiga hal: invalid double-primary-key logical SQL dinormalkan; permission evaluation sale-credit dibuat explicit internal seam; owner gate G5 dibuat blocking/fail-closed untuk backoffice non-cash, bukan diasumsikan selesai.
- `git diff --check` dijalankan sebelum commit dan tidak menghasilkan whitespace/error output.

Dokumen ini tidak mengklaim runtime verification karena lane memang docs-only.
