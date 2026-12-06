# Implementation Spec — `receivables-core`

Status: implementation-ready target specification, docs-only. Disusun 2026-12-06 dari baseline worktree `d67296b`, kemudian diperbarui untuk orchestrator constraint exact-money/attachment yang tersedia di main terbaru (`232c380` saat review). Dokumen ini tidak membuka implementasi; implementasi tetap menunggu owner gate.

## 1. Sumber otoritas dan baseline current main

### Sumber yang mengikat

1. `docs/specs/2026-12-02-piutang-pelanggan-kredit.md` — kontrak target dan 25 owner decisions.
2. `docs/specs/2026-12-02-credit-receivables-capability-map.md` — module boundary/build order.
3. `docs/specs/2026-12-03-customer-credit-policy.md` — projected-state policy evaluation exact.
4. `docs/specs/2026-12-03-accounting-core.md` — journal double-entry, reversal-only, exact money.
5. `docs/design/exact-money-migration-plan.md` di main — semantic money/quantity/rate split, scale conflict, dan owner-gated exact representation.
6. ADR `0011` dan `0012` — prerequisite production-grade dan owner amendments accounting/access.
7. `docs/design/threat-model-anti-fraud.md`, terutama AC-05/AC-06 dan D10–D12.
8. `docs/design/reminder-notifikasi-piutang.md` plus merged implementation `src/receivable-reminders/*`.
9. `docs/design/migrasi-cutover-plan.md`, terutama piutang pembuka per dokumen.
10. `docs/design/payment-attachment-evidence-spec.md` di main — attachment/evidence generik; `receivable_payment` baru future reserved, bukan scope V1 attachment.

### Fakta current main yang harus dipakai, bukan dibayangkan

- `SCHEMA_VERSION = 12`; migration v-next modul ini adalah `0013` bila owner mengizinkan schema change.
- `identity-access` sudah ada: server-side permission registry, actor/device/location context, approval object, audit append-only. Permission memakai dot notation seperti `sale.create`; `piutang.payment.create` dan `customer.credit_hold.write` sudah ada sebagai `reserved-future`.
- `accounting-core` sudah ada: COA `1100 Piutang Usaha`, journal immutable integer minor units, `postBusinessDocument`, posting rule sets versioned, opening balance batch, reversal/correction journal.
- `buildSaleJournalLines` sudah mendukung `financing` ke slot `sale.asset.receivable`, tetapi sale production path saat ini masih menolak underpayment (`totalPaidMinor < collectibleMinor`) dan belum mempunyai dokumen piutang/customer/policy.
- Existing `sale_documents` dan `payment_allocations` memakai `REAL` legacy. Exact-money migration sedang berjalan; modul ini **tidak boleh menambah REAL baru** dan harus memakai integer minor unit untuk semua kolom/API baru.
- `receivable-reminders` sudah merged tetapi membaca view/table `receivable_reminder_open_items`. View itu belum ada, sehingga service menghasilkan `no_source`/`sourceStatus=unavailable`. Spec ini mendefinisikan read model exact dan adapter money-boundary minimal agar status itu hilang tanpa menambah delivery channel baru.

### Tension baseline yang diselesaikan di sini

- Docs lama memakai nama capability `credit-sale`/`receivable-payment`; implementation registry current main memakai dot notation dan sudah mereservasi `piutang.payment.create`. Spec ini memakai keys registry: `sale.credit_create`, `piutang.payment.create`, `piutang.payment.reverse`, `piutang.read`, `piutang.opening.import`. Nama lama hanya label konseptual.
- `sale.asset.receivable` posting rule current main memakai dimension `locationId`; opening balance rules memakai `originLocationId`. Untuk piutang, `locationId` pada line AR sale **harus sama dengan origin location sale**. Payment AR memakai `originLocationId` invoice. Jangan mengubah arti origin menjadi lokasi collection.
- Migration plan lama menyebut “POS dulu; akuntansi saldo pembuka menyusul”; spec/ADR accounting 2026-12-03 lebih baru dan mengikat: piutang production harus double-entry sejak awal. Opening AR masuk batch opening balance `1100` dengan offset `3900`.

## 2. Objective dan capability map

`receivables-core` membuat piutang per faktur secara system-generated dari sale kredit atau opening balance resmi; menerima cicilan partial/multi-faktur di counter/backoffice; menjaga tender terpisah dari allocation; memposting konsekuensi AR/cash/bank ke journal; dan menyediakan open-items exact untuk policy, reminder, reporting, dan investigation.

| Capability | V1 minimum | Deferred |
|---|---|---|
| Credit sale | full/partial financing dari sale POS; due date final; policy snapshot; atomic sale+inventory+payment allocation+receivable+journal+audit | pricing/discount/promo engine |
| Receivable document | immutable invoice fact, sale/opening origin, exact due/amount/origin location, derived status | write-off/potongan pelunasan |
| Payment allocation | partial, multi-invoice, multi-tender configurable, counter/backoffice, overpayment `cash_change`/`rejected` | deposit overpayment, write-off allocation |
| Correction | reversal-only narrow path untuk payment reversal bila owner gate menerima sebagai V1 integrity minimum | partial allocation edit, free-form adjustment, sale cancellation workflow penuh |
| Policy integration | server-side projected evaluation, snapshot, block/warn/approval boundary | risk scoring, auto-hold |
| Accounting | posting rules sale credit + AR payment + reversal; opening batch linkage | full financial-report AR subledger UI |
| Reminder integration | exact view `receivable_reminder_open_items` | delivery baru, customer-facing reminder |
| Migration readiness | schema/contract opening balance per invoice, batch/evidence refs | production import UI/cutover execution |
| API/UI | kasir sale credit, open items, payment counter/backoffice mobile, detail drill-down | CRM, aging bucket reporting lanjutan |

## 3. Non-negotiable invariants

1. Tidak ada piutang manual bebas. `source_type` hanya `sale` atau `opening_balance` pada V1.
2. Invoice, allocation, tender, journal, dan audit facts immutable setelah posted. Tidak ada UPDATE/DELETE business facts; koreksi memakai reversal/correction rows/dokumen.
3. Outstanding adalah derived, tidak pernah disimpan sebagai truth editable:
   `outstanding = initial_outstanding_minor - valid_payment_allocation_minor + valid_reversal_allocation_minor - cancellation_amount_minor - valid_credit_reduction_minor`.
   Pada V1 `valid_credit_reduction_minor` selalu nol karena write-off/retur potong piutang deferred; `cancellation_amount_minor` hanya muncul lewat cancellation fact resmi.
4. Outstanding tidak boleh negatif. Overpayment tidak boleh membuat AR/deposit negatif atau positif diam-diam.
5. Risk exposure customer global across locations. `origin_location_id` invoice immutable; payment tidak memindahkan origin.
6. Satu database transaction untuk business document + allocations/tenders + journal + audit/idempotency. Kegagalan journal rollback total.
7. Semua money baru exact integer minor unit pada canonical scale yang owner-approved (`bigint` di TypeScript, `INTEGER` di SQLite, decimal integer string di API). Tidak ada float authoritative atau kolom REAL baru. Scale tersebut tidak diputuskan diam-diam oleh modul ini.
8. Permission enforcement server-side. UI boleh menyembunyikan tetapi tidak pernah menjadi kontrol.
9. Backdating ekonomis boleh hanya lewat `received_at`; `recorded_at` server immutable dan audit harus membedakan keduanya.
10. Reminder hanya membaca read model; tidak boleh memutasi piutang atau posting payment.

## 4. Lifecycle invoice piutang

### 4.1 Creation origin

#### Sale origin

Invoice lahir ketika sale posted memiliki financed amount > 0. Data wajib:

- sale ref dan source line/event version;
- customer/counterparty id stabil;
- invoice/document date business date final;
- due date final;
- financed/original/initial outstanding amount;
- origin location dari sale, immutable;
- actor/device/session/location context;
- policy evaluation snapshot dan approval reference bila ada;
- journal reference hasil posting sale.

Jika sale mixed cash/non-cash/credit, payment allocation sale existing tetap menyimpan tender uang nyata, sedangkan bagian kredit direpresentasikan eksplisit sebagai financing allocation atau metadata sale exact. `total_tendered` dan `total_financed` tidak boleh dicampur.

Arithmetic wajib:

```text
sale_due = total sale setelah discount/pajak exact
financed <= sale_due
net_tender = gross_tender - cash_change
net_tender + financed = sale_due
```

Contoh owner: total Rp100.000, cash Rp60.000, kredit Rp50.000 ⇒ financed Rp50.000, cash net Rp50.000, cash change Rp10.000.

#### Opening-balance origin

Invoice opening lahir hanya dari migration/import service resmi yang permission-gated, dry-run-able, checksummed, dan teraudit. Field wajib per dokumen: customer, external/original document number, document date, due date, initial outstanding pada cut-off, origin location, evidence reference, opening batch id. Nilai asli invoice boleh tidak tersedia; jangan memalsukannya. Simpan `original_amount_minor` nullable untuk opening dan `original_amount_unknown` indicator/derivation evidence. Untuk sale origin `original_amount_minor` wajib sama dengan initial outstanding.

Setiap invoice opening harus terhubung ke `accounting_opening_balance_batches/lines` yang memposting debit `1100` dengan dimensions counterparty + origin location dan offset `3900`. Import tidak boleh direct DB write di luar posting/import service.

### 4.2 Due date dan dates

- `document_date`: tanggal ekonomis dokumen. Untuk sale, tanggal bisnis sale final; untuk opening, tanggal dokumen sumber bila valid atau cutover date sesuai evidence mapping.
- `due_date`: wajib, format `YYYY-MM-DD`, tidak null.
- Resolution due date sale: transaction override berpermission → customer default → tier default → global default (awal 10 hari configurable). Lineage disimpan.
- `days_overdue = max(0, business_date - due_date)` dalam whole calendar days. Contoh due 10 Jan dievaluasi 11 Jan = 1.
- `received_at` payment adalah tanggal ekonomis yang dinyatakan user dan boleh lampau sesuai policy; `recorded_at` adalah server timestamp immutable.

### 4.3 Derived status

Status bukan truth mutable. View/read model menurunkan:

- `open`: outstanding > 0 dan belum ada allocation valid;
- `partial`: outstanding > 0 dan ada allocation valid;
- `paid`: outstanding = 0;
- `cancelled`: outstanding/invoice dibatalkan oleh reversal/cancellation document resmi yang terlink;
- `void`: reserved compatibility untuk read model reminder; V1 tidak menghasilkan `void` dari aksi manual.

Tidak ada checkbox/manual “lunas”. Tidak ada endpoint status override. Jika owner nanti membutuhkan sengketa/write-off, itu dokumen terpisah berpermission, bukan edit status.

### 4.4 Void/cancel dan reversal boundary

V1 conservative minimum:

1. Payment reversal whole-document disediakan sebagai integrity path bila gate owner menyetujui; reversal tidak menghapus payment asal. Ia membuat reversal document/rows terlink, memakai kanal uang yang sama persis dengan net tender asal (`mirrorOriginalTenders`), memakai permission `piutang.payment.reverse`, reason wajib, approval bila policy/threshold meminta, dan journal reversal terlink. Substitusi kanal/refund berbeda deferred ke settlement/refund lane.
2. Reversal payment mengembalikan outstanding invoice dengan reversal allocation facts; tidak mengubah allocation asal. Reversal tunai memakai cash session saat reversal dilakukan; reversal tidak menulis ulang sesi historis.
3. Partial allocation edit tidak ada. Bila hanya sebagian salah, reverse whole payment lalu catat payment baru yang benar.
4. Sale credit cancellation bukan UI bebas. Bila sale belum punya payment dan lane sale reversal resmi tersedia, invoice hanya boleh `cancelled` oleh dokumen reversal sale yang atomically juga mereversal journal/inventory. Bila sudah ada payment, cancellation diblokir sampai settlement/refund lane memutuskan uang pelanggan secara eksplisit.
5. Opening invoice yang salah tidak “dihapus”; correction migration harus batch reversal/correction resmi. Detail full correction import deferred ke migration-cutover.

Owner gate tersisa: apakah whole-payment reversal masuk V1 atau owner secara eksplisit menerima operasional tanpa correction path. Rekomendasi conservative: **masuk V1** karena threat model menuntut reversal-only correction dan accounting sudah menyediakan primitive reversal.

## 5. Payment allocation dan collection

### 5.1 Facts yang dipisahkan

- **Tender**: uang nyata yang diterima/change outcome per channel/bank.
- **Allocation**: jumlah yang dipakai menurunkan invoice open milik customer yang sama.
- **Overpayment outcome**: `cash_change`, `rejected`, atau `deposit` (deferred; V1 tidak boleh memilihnya kecuali deposit lane nyata).

Formula exact:

```text
sum(tender.gross_minor) - cash_change_minor = sum(allocation.amount_minor)
allocation.amount_minor > 0
sum(allocation.amount_minor) > 0
allocation ke invoice <= outstanding invoice saat commit
```

Tidak ada allocation ke customer lain. Tidak ada channel `creates_receivable` sebagai tender pembayaran piutang.

### 5.2 Counter collection

- `collection_context='counter'` untuk kasir/device counter.
- Bila tender memakai channel `affects_cash_drawer`, wajib ada open cash session pada location+device actor.
- Cash allocation/tender masuk expected cash sesi; cash change mengurangi expected cash.
- Non-cash counter tetap perlu settlement bank/channel valid sesuai channel metadata.
- Multi-tender boleh bila configuration aktif; enable/disable, permission, channel combination, dan skema kombinasi harus eksplisit, bukan hardcoded.

### 5.3 Backoffice collection

- `collection_context='backoffice'` untuk transfer langsung ke pemilik/penagihan non-counter.
- Tidak memerlukan drawer session dan tidak masuk expected cash laci.
- Channel `affects_cash_drawer` dilarang.
- Settlement bank/channel wajib jelas; evidence attachment/rekonsiliasi non-tunai lanjutan deferred tetapi metadata reference harus dapat disimpan. Tanpa evidence terverifikasi, tender tetap posted sebagai `settlement_status='unverified'` dan tidak boleh ditampilkan seolah sudah reconciled.
- Header mencatat recording location/device/actor. Allocation/journal AR mewarisi origin location invoice. Cash/bank debit line memakai settlement location/context yang valid. Satu backoffice payment dapat menjangkau invoice lintas origin location untuk customer sama.

### 5.4 Overpayment cicilan

V1 outcomes:

- `cash_change`: hanya valid pada counter bila ada open cash drawer session yang secara fisik dapat mengeluarkan change; change selalu outflow tunai dari drawer, terlepas apakah tender sumbernya cash atau non-cash. Backoffice tanpa drawer tidak boleh mengaku cash change.
- `rejected`: posting ditolak; user harus mengubah tender/allocation.
- `deposit`: reserved/deferred sampai deposits-returns-refunds. Jangan membuat row deposit palsu atau akun `2200` tanpa dokumen deposit nyata.

Default rekomendasi owner adalah cash change bila konteks valid; otherwise reject. Config tidak boleh mengalahkan realitas drawer/channel.

### 5.5 Concurrency dan idempotency allocation

- Invoice allocation check-and-insert harus atomic dalam transaction SQLite `BEGIN IMMEDIATE`/mechanisme equivalent.
- Gunakan conditional aggregate validation `SUM(valid allocations)` saat commit; jangan read-then-write tanpa locking.
- Idempotency key unik untuk payment document dan child rows deterministic (`key:tender:n`, `key:allocation:n`). Replay payload sama mengembalikan dokumen sama; key sama payload beda ditolak.
- Test multi-process child nyata wajib membuktikan dua payment concurrent tidak dapat melebihi outstanding dan approval consume exactly-once.

Payment posting sequence wajib:

1. Validasi permission, actor location/device/session, channel metadata, allocation shape, backdate policy, approval payload, dan overpayment outcome.
2. `BEGIN IMMEDIATE` atau equivalent serializing transaction.
3. Re-read/lock semua target invoice untuk customer yang sama; hitung outstanding net dari payment allocations minus reversal allocations dan cancellation facts; tolak bila allocation melebihi outstanding, invoice cancelled/paid, atau customer mismatch.
4. Hitung exact tender/change/allocation/journal lines sekali; jangan parse ulang float.
5. Panggil `postBusinessDocument`; insert payment document/tenders/allocations dalam `businessWrite` dengan `journal_id` yang dikembalikan callback. Journal, business facts, approval consume, audit, dan idempotency rows commit/rollback bersama.
6. Response dibaca setelah commit dari stored facts. Replay idempoten tidak boleh mengeksekusi ulang businessWrite.

Sale credit sequence analog: policy evaluation dan exact sale totals terjadi dalam serializing transaction; sale/inventory/payment allocation facts dan journal posting atomically, lalu invoice piutang ditulis dalam business write path yang sama dengan journal id final.

## 6. Integration `customer-credit-policy`

`customer-credit-policy` sedang dibangun paralel. Receivables tidak boleh mengimplementasikan policy sendiri atau membaca tabel master mentah lalu menginterpretasikan ulang. Ia memakai service contract berikut.

### 6.1 Exact evaluation input

Sebelum credit sale commit, server memanggil evaluation service dalam transaction/locking strategy yang race-free:

```ts
interface ReceivableCreditEvaluationInput {
  customerId: string;
  customerVersion: string;
  proposedFinancedAmountMinor: bigint;
  transactionDate: string;       // YYYY-MM-DD
  dueDate: string;               // final setelah resolution
  actor: ActorContext;           // user/session/device/location/isRemote
  sourceDocumentPayloadHash: string;
  cartHash: string;
  locationId: number;
  existingOpenReceivables: Array<{
    receivableId: string;
    outstandingAmountMinor: bigint;
    dueDate: string;
    originLocationId: number;
    status: 'open' | 'partial';
  }>;
  manualHoldState: CustomerManualHoldState;      // type exported customer-credit-policy
  effectivePolicy: EffectiveCustomerCreditPolicy; // global→tier→customer resolution snapshot input
  approval?: { approvalId: string; code?: string };
}
```

Input open receivables berasal dari read model receivables global across locations, tidak dibatasi lokasi kasir. Policy module boleh membaca sendiri bila transaction boundary/locking memungkinkan, tetapi semantics input tetap projected-state global.

### 6.2 Output dan snapshot wajib

```ts
type PolicyLineage = 'global' | 'tier' | 'customer';
type EffectiveLimit<T> =
  | { state: 'unlimited'; value: null; lineage: PolicyLineage }
  | { state: 'value'; value: T; lineage: PolicyLineage };
type CreditEnforcementAction = 'allow' | 'warn' | 'block';

interface ReceivableCreditEvaluationResult {
  decision: 'allowed' | 'warned' | 'blocked' | 'override_required';
  effectiveDimensions: {
    maxOutstandingAmount: {
      limit: EffectiveLimit<bigint>;
      action: CreditEnforcementAction;
      actionLineage: PolicyLineage;
    };
    maxOpenDocumentCount: {
      limit: EffectiveLimit<number>;
      action: CreditEnforcementAction;
      actionLineage: PolicyLineage;
    };
    maxOverdueDays: {
      limit: EffectiveLimit<number>;
      action: CreditEnforcementAction;
      actionLineage: PolicyLineage;
    };
  };
  projectedOutstandingAmountMinor: bigint;
  projectedOpenDocumentCount: number;
  currentMaxOverdueDays: number;
  reasons: Array<{ code: string; severity: 'warn' | 'block'; message: string }>;
  approvalCanOverride: boolean;
  policyVersionHash: string;
  inputHash: string;
  evaluatedAt: string;
}
```

Snapshot lengkap disimpan pada sale/receivable document sebagai immutable JSON plus hash. Snapshot tidak menggantikan audit event. Bila decision `blocked` tanpa approval valid: rollback total. Bila `warned`: sale boleh lanjut, warning tampil dan evidence tercatat. Bila `override_required`/blocked with approval possible: approval object transaction-bound harus valid, exact payload/cart/amount/customer/device/location, unexpired, unconsumed, wrong-attempts valid, lalu consume atomic dalam transaction yang sama.

### 6.3 Priority dan boundary

1. `credit_enabled=false` hard-stop kasir sebelum dimensi limit. Exception owner/admin hanya melalui approval object sekali pakai; customer tetap disabled setelah transaksi.
2. Manual hold dievaluasi setelah credit_enabled dan sebelum dimension limits. V1 hold mode `block` saja. Hold hanya memblokir kredit baru; cash sale/payment tetap boleh.
3. Dimension limits: `max_outstanding_amount`, `max_open_document_count`, `max_overdue_days`; enforcement per dimension `allow/warn/block`; resolution per field global → tier → customer.
4. Limit equality: trigger hanya bila projected value `>` limit; limit adalah maksimum inklusif yang masih boleh.
5. Approval tidak mengubah master policy, tier, customer, limit, atau hold.

### 6.4 Policy race-free invariant

Dua sale concurrent tidak boleh sama-sama lolos karena masing-masing membaca outstanding lama. Implementation dapat memakai transaction `BEGIN IMMEDIATE`, customer exposure lock table, atau serializable equivalent SQLite. Mekanisme teknis boleh dipilih implementation lane, tetapi acceptance test multi-process wajib membuktikan invariant.

## 7. Integration accounting-core

### 7.1 Posting boundary

Receivables tidak menulis `accounting_journal_lines` langsung. Ia membangun semantic posting payload/lines lalu memanggil `postBusinessDocument` dalam transaction yang sama. Journal service tetap authority untuk balance, immutable journal, account mapping/version hash, idempotency, actor context, reversal/correction.

### 7.2 Sale credit journal

Untuk sale dengan financing:

```text
Dr 1000/1010/1020      net tender sesuai custody cash/bank/clearing
Dr 1100 Piutang Usaha  financed amount
Dr 4100/…              discount/contra bila ada sesuai accounting rule
  Cr 4000 Penjualan
  Cr 2100 PPN keluaran bila ada
  Cr 1200 Persediaan / Dr 5000 COGS sesuai cost movement
```

Dimensions minimum AR sale: `counterpartyType='customer'`, `counterpartyId=customerId`, `locationId=originLocationId`, dan `originLocationId=originLocationId`. Posting rule v-next wajib menyimpan keduanya untuk AR sale agar semantics opening/payment/audit konsisten. Jangan memakai lokasi pembayaran/collection.

Modifikasi current implementation yang diperlukan:

1. Input sale posting dipartisi sebelum exact totals: monetary payments = channel `creates_receivable=0`; financing = channel `creates_receivable=1`. `exactSaleTotals` tidak lagi menolak underpayment bila persamaan exact `monetaryGrossMinor + financedMinor - saleDueMinor = cashChangeMinor >= 0` terpenuhi.
2. Channel financing internal tidak dilookup ke `accounting_channel_custody_versions` dan tidak menjadi tender uang. Ia hanya menjadi financing input `sale.asset.receivable` plus allocation-channel fact.
3. `buildSaleJournalLines` harus mengizinkan `tenders=[]` untuk full credit sale (`financed == saleDue`). Saat mixed sale, tender moneter diposting seperti existing. Cash change tetap direpresentasikan sebagai outflow cash drawer/net cash line, bukan dimasukkan sebagai change pada tender non-cash; ini konsisten dengan doctrine QRIS-overpay/kembalian tunai di accounting plan.
4. Sale document payload accounting harus memakai total tender/financed/change exact, bukan parsing ulang REAL sebagai truth baru.
5. `buildSaleJournalLines` existing financing path dapat dipakai setelah dimensi AR diperluas: posting rule/dimension migration v-next wajib menambahkan `originLocationId` sebagai required dimension AR. Untuk sale, `locationId` dan `originLocationId` sama-sama berisi invoice origin.
6. `customer-credit-policy` memiliki customer master dan wajib memastikan dimensi `accounting_counterparties` bertipe `customer` memakai stable id yang sama/terpetakan 1:1. Receivables hanya memvalidasi counterparty aktif dan memakai id itu; ia tidak membuat shadow counterparty atau sinkronisasi terpisah yang dapat drift.

### 7.3 Receivable payment journal

Untuk payment allocation valid:

```text
Dr 1000 Kas / 1010 Bank / 1020 Clearing   net tender sesuai channel settlement
  Cr 1100 Piutang Usaha                  sum allocation per invoice
```

Dimensions:

- debit asset: settlement location, channel/bank/cash session bila ada;
- credit AR per allocation: `counterpartyType='customer'`, `counterpartyId`, `originLocationId` invoice;
- line memo/source id menaut invoice id agar drill-down exact.

`documentDate` journal payment adalah `received_at` karena itu tanggal ekonomis pembayaran. Current `postBusinessDocument` menolak semua operational backdating; receivables lane harus mengamend guard itu secara sempit sesuai bagian 9.5, bukan membypass accounting atau memakai source type migration.

Posting rule sets v-next wajib seed/versioned untuk source types baru:

| source_type | slot | account | required dimensions |
|---|---|---|---|
| `receivable_payment` | `receivable_payment.asset.cash` | `1000` | `locationId,cashSessionId` |
| `receivable_payment` | `receivable_payment.asset.bank` | `1010` | `locationId,bankId` |
| `receivable_payment` | `receivable_payment.asset.clearing` | `1020` | `locationId,paymentChannelCode` plus `bankId` bila channel metadata mewajibkan |
| `receivable_payment` | `receivable_payment.asset.receivable` | `1100` | `counterpartyType,counterpartyId,originLocationId` |
| `receivable_payment_reversal` | same slots/accounts/dimensions | same | reversal lines inverse; settlement dimensions memakai reversal context |

Rule hash/version mengikuti accounting-core immutable posting-rule versioning. Tidak ada direct journal insert tanpa rule aktif; missing rule/account adalah hard-fail rollback.

Overpayment:

- `cash_change` mengurangi debit cash net; tidak ada AR/deposit tambahan;
- `rejected` tidak diposting;
- `deposit` dilarang di V1.

Payment reversal: bangun inverse lines eksplisit dan posting melalui `postBusinessDocument` sebagai source `receivable_payment_reversal` dengan `reversalOf` menunjuk journal payment asal. **Jangan memakai helper `reverseJournal` apa adanya** untuk payment reversal operational: helper current main menyalin dimensions asal, termasuk cash session/location lama, padahal reversal tunai terjadi pada sesi/context baru. Lines inverse harus mempertahankan AR dimensions invoice/counterparty/origin, tetapi settlement asset lines memakai location/channel/bank/cash session reversal yang sah. Journal tetap balanced, immutable, exact, reasoned, dan satu reversal per payment.

### 7.4 Cash drawer integration exact

Current close-drawer truth menghitung cash sale dari `payment_allocations` pada channel `affects_cash_drawer` lalu mengurangi `sale_documents.change_amount`. Receivables harus memperluas expected cash tanpa mengubah arti sale existing:

```text
payment_cash_effect = sum(tender.gross_minor - tender.change_minor)
  untuk payment document counter yang memakai custody cash_drawer
reversal_cash_effect = -payment_cash_effect_mirror
  untuk reversal document yang memakai custody cash_drawer
expected_cash = opening_float
  + existing_sale_cash_net
  + payment_cash_effect
  + reversal_cash_effect
  + cash movement lain yang sah di modul masing-masing
```

Reversal tunai memakai sesi laci saat reversal dilakukan, bukan mengubah sesi historis payment asal. Backoffice tidak pernah masuk expected cash. Close session tidak boleh silently mengabaikan receivable payment/reversal; regression reconciliation wajib membandingkan operational expected cash dengan journal `1000` per cash session.

### 7.5 Opening balance batch linkage

Import invoice opening membuat/mereferensikan opening balance batch. Setiap invoice harus memiliki `opening_balance_batch_id`, `opening_balance_line_no`, dan `journal_id` setelah posted. Batch draft/approved/posted mengikuti accounting-core. Tidak boleh invoice opening readable sebagai open item sebelum batch posted atomically atau dalam transaction import yang sama. Evidence original invoice ref disimpan; unknown original amount tidak boleh disamarkan.

## 8. Integration `receivable-reminders`: exact read model

### 8.1 Current merged engine facts

Reminder implementation current main membaca table/view bernama `receivable_reminder_open_items`; bila object itu tidak ada, service menghasilkan `no_source`/`sourceStatus=unavailable`. Contract pre-exact yang dipakai implementation lama adalah:

```sql
invoice_id TEXT,
customer_id TEXT,
customer_name TEXT,
location_id INTEGER,
document_date TEXT,       -- YYYY-MM-DD
due_date TEXT,            -- YYYY-MM-DD
original_amount NUMBER,
outstanding_amount NUMBER,
status TEXT
```

Engine semantics yang harus dipertahankan:

- item dengan `outstandingAmount <= 0` dibuang dari digest;
- `status='void'` atau `'cancelled'` dibuang dari digest;
- bucket exact: H-7 delta +7, H-1 +1, due today 0, overdue delta negatif; due masa depan lain `'none'`;
- stale outbox revalidation: cancelled/void menjadi `skipped_cancelled`; missing/outstanding<=0/status paid menjadi `skipped_paid`;
- location filter memakai integer `locationId` yang merupakan origin location invoice.

Contract lama itu Number/REAL dan bukan target money posture. Jangan menganggapnya authoritative atau membangun representation paralel di reminder.

### 8.2 Exact projection owned by receivables-core

`receivable_reminder_open_items` harus menjadi projection/view yang dimiliki `receivables-core` di atas immutable receivable facts. Recommendation ini masih owner gate koordinasi exact-money, tetapi conservative default-nya jelas: receivables-core owner karena hanya receivables-core yang tahu invoice/payment/reversal/cancellation truth.

Primary exact columns v-next:

```sql
invoice_id TEXT NOT NULL,
customer_id TEXT NOT NULL,
customer_name TEXT NOT NULL,
location_id INTEGER NOT NULL,
document_date TEXT NOT NULL,
due_date TEXT NOT NULL,
original_amount_minor INTEGER,          -- NULL bila opening original unknown
original_amount_unknown INTEGER NOT NULL,
outstanding_amount_minor INTEGER NOT NULL,
status TEXT NOT NULL
```

Logical SQL shape:

```sql
SELECT
  rd.id AS invoice_id,
  rd.customer_id,
  c.display_name AS customer_name,
  rd.origin_location_id AS location_id,
  rd.document_date,
  rd.due_date,
  rd.original_amount_minor,
  rd.original_amount_unknown,
  rod.outstanding_minor AS outstanding_amount_minor,
  rod.derived_status AS status
FROM receivable_documents rd
JOIN customers c ON c.id = rd.customer_id
JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id;
```

View mengeluarkan **semua invoice beserta derived status**, termasuk open/partial/paid/cancelled/void dan outstanding nol. Ini wajib karena stale-outbox revalidation membedakan `cancelled`/`void` dari paid; engine digest sendiri yang memfilter cancelled/void/outstanding<=0 dari digest harian.

Untuk opening invoice dengan original amount unknown, `original_amount_minor` harus NULL dan `original_amount_unknown=1`; jangan memakai sisa sebagai original palsu.

### 8.3 Reminder adapter exact boundary

Integration receivables mencakup minimal money-adapter update pada reminder existing, **bukan delivery channel baru**:

1. `readOpenItems` membaca `*_minor` exact columns dengan bigint-safe SQLite reads.
2. Digest item/open item money type menjadi canonical minor bigint/decimal-string boundary, bukan JS `number` authoritative.
3. Bucket totals, priority customer totals/sorting, dan message formatting dihitung/diformat dari exact minor. Formatting presentation-only.
4. Status/date/bucket/snooze/location semantics existing tidak berubah.
5. `no_source` hilang karena projection exists dan query valid; empty result berarti memang tidak ada piutang, bukan source unavailable.
6. Receivables-core tidak menulis reminder/outbox/follow-up state; reminder tetap read-only terhadap piutang.

`receivable_reminder_outbox_items.amount` existing adalah durable `REAL` legacy. Itu hutang exact-money migration, bukan schema baru yang dibuat receivables. Conservative sequencing: exact-money reminder slice mengubah/mentransisikan outbox amount sebelum atau bersama hardening receivables integration. Bila owner secara eksplisit menerima transisi legacy, outbox copy harus dipahami sebagai downstream evidence legacy, bukan truth; digest/open-item authoritative facts tetap exact minor dari receivables.

Numeric compatibility columns (`original_amount`, `outstanding_amount`) hanya boleh ditambahkan sementara bila owner/exact-money lane menyetujui compatibility window. Mereka harus generated deterministic dari exact facts, tidak boleh dibaca oleh adapter exact baru, tidak boleh diupdate manual, dan tidak boleh memakai hardcoded `/100` sebelum canonical scale diputuskan.

## 9. Permission, approval, audit, location scope, backdate

### 9.1 Permission keys concrete

Tambahkan/aktifkan di permission registry:

- `piutang.read` — open items, invoice/payment detail, customer exposure non-sensitive; location-scoped.
- `sale.credit_create` — membuat sale dengan financed amount > 0; selain `sale.create` existing. Keduanya wajib.
- `sale.credit_due_date.override` — override due date transaksi.
- `piutang.payment.create` — activate reserved key untuk counter/backoffice payment.
- `piutang.payment.reverse` — reversal whole payment; remote-restricted.
- `piutang.opening.import` — create/import opening receivable batch; remote-restricted, owner/admin tinggi.
- Approval decision keys: `approval.decide.sale.credit_create`, `approval.decide.piutang.payment.reverse`, `approval.decide.piutang.opening.import` bila action approval-enabled.

Tambahkan keys operasional ke `LOCATION_REQUIRED_PERMISSION_KEYS` bila scope lokasi wajib. Jangan tambahkan payment reversal/import ke PIN session POS scope. `piutang.payment.create` boleh masuk PIN scope hanya bila owner memutuskan counter collection PIN aman; conservative default: tidak, karena piutang sensitif.

### 9.2 Approval policy

- Credit block/`credit_enabled=false` exception: transaction-bound, exact customer+amount+cart hash+location/device+cashier, expires 5–15 menit, one-time consume atomic, wrong attempts bounded.
- Backdate threshold configurable through identity policy (`action_type` receivable payment, metric umur backdate/amount sesuai registry capability). Threshold tidak hardcoded.
- Payment reversal reason wajib dan approval sesuai policy amount/location.
- Approver/actor sama, expired/consumed/reused approval, atau payload berubah harus gagal dan audited.

### 9.3 Audit minimum

Audit append-only untuk: credit evaluation warn/block/override, due-date override, sale credit posted, payment posted/reversed, backdated received_at, opening import dry-run/create/approve/post, permission/approval denied attempts, cross-location collection. Event harus menjawab actor, approver, action, object, before/after atau payload hash/context, reason, location/device/session, remote/local, correlation/idempotency.

### 9.4 Location visibility

- Outstanding/risk enforcement global across locations.
- Read list kasir default dibatasi location scope actor; owner/admin dengan company/cross-location read dapat melihat global.
- Payment counter dibatasi open cash session location/device actor, tetapi invoice yang ditagih boleh berasal dari lokasi lain bila actor punya scope yang sah. Cross-location attribution tidak mengubah origin.
- Backoffice centralized owner boleh mencatat transfer pemilik pusat; permission/location scope menentukan visibility, bukan memindahkan AR.

### 9.5 Backdate policy

- `received_at` tidak boleh future melewati toleransi kecil clock skew configurable.
- Backdate masa lalu diizinkan karena transfer langsung nyata, tetapi umur/nominal backdate melewati threshold memerlukan permission/approval.
- Aging/enforcement memakai business date dan due date exact; reminder/investigasi harus dapat melihat discrepancy `received_at` vs `recorded_at`.
- Journal `document_date` memakai `received_at` untuk payment/reversal agar tetap tanggal ekonomis. Karena current journal-service hard-coded menolak operational backdate, implementation receivables harus menambah gate sempit di accounting-core: hanya source type `receivable_payment`/`receivable_payment_reversal`, hanya setelah identity policy/approval backdate tervalidasi, dengan evidence hash/approval id masuk payload journal. Ini bukan endpoint backdating bebas dan tidak melonggarkan sale/inventory/purchase/backoffice document lain.
- Bila owner menolak amendment accounting tersebut, fallback explicit adalah journal memakai recorded business date dan `received_at` hanya operational/audit fact; fallback itu mengubah recognition date dan harus diputuskan owner, bukan implementation diam-diam.

## 10. Exact money, quantity, dan rate posture

`docs/design/exact-money-migration-plan.md` di main adalah authority tambahan. Spec ini tidak menganggap precision/scale sudah owner-approved.

### 10.1 Semantic types dipisahkan

| Semantic type | Contoh di receivables | Canonical direction | Bukan |
|---|---|---|---|
| Money | invoice original/outstanding, tender gross/net, allocation, cash change, credit limit | exact integer minor units (`bigint` domain, SQLite `INTEGER`, decimal integer string API) | quantity, count, percent |
| Quantity | qty item pada sale origin | exact decimal text/strategy dari exact-money lane; bukan minor unit | money |
| Rate/percent | discount/tax pada sale origin | exact decimal/scaled strategy dari exact-money/accounting lane; tax basis points tidak dicampur dengan discount percent | money, quantity |
| Count/id/age | open document count, overdue days, location id | safe integer operational fact | money |

Credit limit, financed amount, invoice amount, allocation, journal AR/cash/bank, reminder totals, dan outbox amount semuanya **money** dan harus memakai scale/canonical representation yang sama. Quantity dan rate tidak boleh ikut suffix `*_minor` atau scale money.

### 10.2 Owner-gated canonical scale

Direction money sudah confirmed: exact integer minor units, no raw JSON number untuk exact money, bigint arithmetic server-side, bigint-safe SQLite reads. Namun **canonical scale belum final owner-approved**. Accounting existing efektif scale-2/sen; sebagian approval/policy evidence existing berperilaku scale-0-like/whole-rupiah. Rekomendasi conservative spec ini: scale 2 untuk semua arti `minor`, tetapi itu owner gate sebelum implementation hardening.

Konsekuensi docs/spec ini:

1. Semua nama `*_minor` berarti canonical minor scale yang nanti diputuskan owner; schema tidak menyimpan scale per row.
2. Contoh angka di spec/API yang menyebut Rupiah dan minor memakai ilustrasi scale-2 karena itu rekomendasi dan accounting current. Bila owner memilih scale lain, fixtures/examples harus dikoreksi sebelum implementation; semantics invariant tidak berubah.
3. Tidak ada conversion factor `100` yang tersebar di business logic. Conversion hanya ada di boundary compatibility/migration exact-money yang owner-approved.
4. Policy/customer-credit limit memakai canonical money type yang sama dengan receivables/journal; tidak boleh factor-100 mismatch antara enforcement dan sale/journal reality.
5. Quantity input (`qty`) adalah exact decimal quantity, bukan minor. Rate/discount percent memakai exact decimal/scaled rate strategy sendiri. `tax_rate_basis_points` tetap representasi rate berbeda dan tidak dicampur.

### 10.3 Boundary rules

1. Semua kolom/API/variable money baru memakai exact integer minor: suffix `*_minor` untuk database/TS dan string integer di JSON API.
2. SQLite menyimpan canonical minor sebagai `INTEGER` signed 64-bit. Service memvalidasi range dan positive/negative invariant.
3. Parsing input money hanya melalui exact parser/converter canonical setelah scale owner-approved; rounding half-up hanya di input boundary eksplisit.
4. Existing REAL legacy tidak diperluas. Selama exact-money migration belum selesai, sale existing dapat menyimpan legacy columns hanya untuk compatibility, tetapi truth untuk piutang/journal adalah exact minor yang dihitung sebelum insert; `assertStoredMoneyMatchesExact` tetap wajib untuk row legacy.
5. Reminder harus consume exact facts dari receivables-core (`*_minor`) sebagai primary contract. Numeric compatibility projection, bila owner mengizinkan untuk transisi, hanya derived display/legacy shim dan bukan truth/parallel representation.
6. Tidak ada balancing plug tanpa akun/rule eksplisit. Rounding pajak mengikuti accounting-core dan rule deterministic yang owner-approved.

## 11. Schema proposal v-next (`0013`, subject owner gate)

Nama tabel customer mengikuti canonical schema yang dihasilkan lane `customer-credit-policy`; spec policy sengaja belum memfinalkan nama. Foreign key di bawah ditulis sebagai `customers(id)` untuk kontrak implementasi. Jika lane policy memilih nama lain, implementation plan receivables harus memetakan 1:1 tanpa mengubah semantics; jangan membuat tabel customer duplikat.

### 11.1 `receivable_documents`

```sql
CREATE TABLE receivable_documents (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('sale','opening_balance')),
  sale_ref TEXT REFERENCES sale_documents(ref_id),
  opening_balance_batch_id TEXT REFERENCES accounting_opening_balance_batches(id),
  opening_balance_line_no INTEGER,
  external_document_no TEXT,
  document_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  original_amount_minor INTEGER CHECK (original_amount_minor IS NULL OR original_amount_minor > 0),
  original_amount_unknown INTEGER NOT NULL DEFAULT 0 CHECK (original_amount_unknown IN (0,1)),
  initial_outstanding_minor INTEGER NOT NULL CHECK (initial_outstanding_minor > 0),
  currency_code TEXT NOT NULL DEFAULT 'IDR' CHECK (currency_code = 'IDR'),
  origin_location_id INTEGER NOT NULL REFERENCES locations(id),
  due_date_source TEXT NOT NULL CHECK (due_date_source IN ('transaction_override','customer','tier','global','migration')),
  policy_snapshot_json TEXT,
  policy_snapshot_hash TEXT,
  policy_input_hash TEXT,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (
    (source_type = 'sale' AND sale_ref IS NOT NULL AND opening_balance_batch_id IS NULL AND original_amount_minor IS NOT NULL)
    OR
    (source_type = 'opening_balance' AND sale_ref IS NULL AND opening_balance_batch_id IS NOT NULL AND opening_balance_line_no IS NOT NULL)
  )
);
```

Indexes: customer+derived/read path, due date, origin location, sale ref unique per financed sale, opening batch/line unique, idempotency. Immutable triggers reject UPDATE/DELETE.

### 11.2 `receivable_payment_documents`

```sql
CREATE TABLE receivable_payment_documents (
  id TEXT PRIMARY KEY,
  payment_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  document_kind TEXT NOT NULL CHECK (document_kind IN ('payment','reversal')),
  reversal_of_payment_id TEXT UNIQUE REFERENCES receivable_payment_documents(id),
  collection_context TEXT NOT NULL CHECK (collection_context IN ('counter','backoffice')),
  received_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  device_id TEXT NOT NULL,
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  overpayment_outcome TEXT NOT NULL CHECK (overpayment_outcome IN ('none','cash_change','rejected','deposit')),
  payment_policy_snapshot_json TEXT,
  payment_policy_snapshot_hash TEXT,
  total_tendered_minor INTEGER NOT NULL CHECK (total_tendered_minor >= 0),
  cash_change_minor INTEGER NOT NULL DEFAULT 0 CHECK (cash_change_minor >= 0),
  total_allocated_minor INTEGER NOT NULL CHECK (total_allocated_minor > 0),
  settlement_reference TEXT,
  reason TEXT,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (document_kind <> 'reversal' OR reversal_of_payment_id IS NOT NULL),
  CHECK (collection_context <> 'backoffice' OR cash_session_id IS NULL)
);
```

`rejected` outcome tidak menghasilkan posted document; enum hanya reserved bila implementation memilih menyimpan attempted draft. Conservative implementation: jangan simpan attempted posting sebagai document finansial; audit denial/error cukup. Maka enum posted V1 efektif `none|cash_change`. `deposit` reserved dan belum boleh dipakai.

`total_tendered_minor` adalah sum gross tender sebelum change; `cash_change_minor` terpisah; invariant database/service adalah `total_tendered_minor - cash_change_minor = total_allocated_minor`. `payment_policy_snapshot_json/hash` wajib cukup menjawab mengapa posting sah setelah policy berubah: backdating threshold/mode, multi-tender enabled, channel combination valid, drawer requirement, overpayment outcome policy, approval references, dan evaluation metadata versi policy. Snapshot tidak menggantikan audit event.

`received_at` V1 adalah business date exact `YYYY-MM-DD`, bukan user timestamp bebas. `recorded_at` menyimpan timestamp server UTC. Bila evidence settlement nanti membutuhkan jam menit transfer, itu milik settlement evidence/reference, bukan mengubah semantics backdate payment.

### 11.3 `receivable_payment_tenders`

```sql
CREATE TABLE receivable_payment_tenders (
  id TEXT PRIMARY KEY,
  payment_document_id TEXT NOT NULL REFERENCES receivable_payment_documents(id),
  line_no INTEGER NOT NULL,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  custody TEXT NOT NULL CHECK (custody IN ('cash_drawer','bank_direct','provider_custody')),
  bank_id INTEGER REFERENCES banks(id),
  gross_minor INTEGER NOT NULL CHECK (gross_minor > 0),
  change_minor INTEGER NOT NULL DEFAULT 0 CHECK (change_minor >= 0),
  settlement_bank_id INTEGER REFERENCES banks(id),
  settlement_reference TEXT,
  settlement_status TEXT NOT NULL DEFAULT 'unverified' CHECK (settlement_status IN ('unverified','reconciled','exception')),
  idempotency_key TEXT NOT NULL UNIQUE,
  PRIMARY KEY (payment_document_id, line_no)
);
```

V1 hanya boleh membuat `unverified` dari payment posting. Transisi ke `reconciled`/`exception` terjadi hanya melalui settlement-evidence/reconciliation lane berdokumen; payment tender tetap immutable dan transisi tidak boleh mengedit row asal. Bila lane itu membutuhkan link, tambahkan evidence linkage table terpisah, bukan mutasi tender.

### 11.4 `receivable_payment_allocations`

```sql
CREATE TABLE receivable_payment_allocations (
  id TEXT PRIMARY KEY,
  payment_document_id TEXT NOT NULL REFERENCES receivable_payment_documents(id),
  line_no INTEGER NOT NULL,
  receivable_id TEXT NOT NULL REFERENCES receivable_documents(id),
  allocation_type TEXT NOT NULL CHECK (allocation_type IN ('payment','reversal')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  origin_location_id INTEGER NOT NULL REFERENCES locations(id),
  journal_line_no INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (payment_document_id, line_no)
);
```

`origin_location_id` harus equal invoice origin; database trigger/constraint atau service invariant memvalidasi. Immutable triggers wajib. Pada reversal, rows allocation memakai `allocation_type='reversal'` dengan amount positive; sign reversal diturunkan dari allocation type/parent document kind, bukan menyimpan negative amount.

Tender reversal tidak mengedit tender asal. Reversal document berisi tender rows system-generated dari net tender asal (`gross_minor - change_minor` per channel/custody); user tidak bebas mengganti kanal di V1. Karena parent `document_kind='reversal'`, effect cash/bank adalah inverse dari payment asal. Close drawer memakai cash session reversal baru, sedangkan journal inverse lines harus memakai dimension settlement baru tersebut. `reversal_of_payment_id` unique menegakkan exactly-one full reversal per payment.

### 11.5 Cancellation/correction facts dan views

`receivable_document_cancellations` minimal:

```sql
CREATE TABLE receivable_document_cancellations (
  id TEXT PRIMARY KEY,
  receivable_id TEXT NOT NULL UNIQUE REFERENCES receivable_documents(id),
  source_reversal_type TEXT NOT NULL,
  source_reversal_id TEXT NOT NULL,
  cancelled_amount_minor INTEGER NOT NULL CHECK (cancelled_amount_minor > 0),
  reason TEXT NOT NULL,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
```

Unique `receivable_id` memastikan hanya satu full cancellation final per invoice. Facts immutable. `cancelled_amount_minor` adalah jumlah kewajiban yang dihapus oleh cancellation dan harus equal outstanding efektif tepat sebelum cancellation; V1 sale cancellation hanya valid sebelum ada payment allocation net positive, sehingga umumnya equal initial outstanding. Derived status precedence: `cancelled` bila cancellation valid ada; otherwise `paid` bila outstanding nol; otherwise `partial` bila ada allocation payment net positive; otherwise `open`. `void` reserved compatibility dan tidak dihasilkan V1.

`receivable_outstanding_derived` view logical formula:

```text
allocated_minor = sum(payment allocations) - sum(reversal allocations)
outstanding_minor = initial_outstanding_minor - allocated_minor - cancelled_amount_minor - credit_reduction_minor_future
```

V1 `credit_reduction_minor_future=0`; cancellation full adalah satu-satunya pengurang kewajiban selain allocation/reversal dan harus terlink journal reversal/correction resmi. View expose `outstanding_minor`, `allocated_minor`, `last_payment_at`, `derived_status`. Cancellation tidak boleh mengubah invoice asal; pengurangannya muncul hanya lewat fact cancellation. Write-off/potongan pelunasan partial tetap lane berdokumen terpisah dan bukan edit saldo.

`receivable_reminder_open_items`: compatibility projection seperti bagian 8.

### 11.6 Payment channel metadata

`payment_channels` perlu metadata eksplisit v-next:

- `creates_receivable` boolean;
- `usable_for_receivable_payment` boolean;
- `usable_for_credit_sale` boolean;
- `combination_group`/JSON combination policy bila multi-tender configurable;
- existing `requires_bank`, `affects_cash_drawer`, active/sort tetap.

Seed awal conservative: satu channel credit internal seperti `customer_credit` dengan `creates_receivable=1`, tidak affects drawer, tidak usable untuk payment piutang. Ia bukan uang; UI harus menampilkan sebagai pembiayaan/piutang. Nama/code final dapat mengikuti product language owner, tetapi behavior flags exact.

### 11.7 Sale integration rows dan allocation channel

Sale credit harus meninggalkan fakta yang dapat direkonsiliasi tanpa membaca ulang UI payload:

- `sale_documents` memerlukan customer reference nullable (`customer_id`) untuk sale kredit, exact `total_tendered_minor` gross uang nyata, exact `total_financed_minor`, exact `change_minor` atau canonical equivalent yang disediakan exact-money migration lane. Jika lane exact-money sudah menambahkan kolom canonical, receivables memakai itu dan hanya menambah customer/financing linkage yang belum ada; jangan membuat representasi money paralel.
- Legacy `total`, `total_paid`, dan `change_amount` tetap compatibility sampai exact migration. Untuk sale kredit, `total_paid` legacy berarti gross monetary tender saja, **tidak termasuk financing**. Financing bukan paid cash.
- `payment_allocations` existing tetap immutable allocation-channel fact table. Rows untuk channel `creates_receivable=1` wajib ditulis agar rincian channel financing asal tetap ada; flag channel membedakan financing dari uang nyata. Nilai legacy `amount` hanya compatibility; exact authoritative amount ada di exact sale/receivable fields.
- Partition exact saat posting: monetary allocation = channel `creates_receivable=0`; financing allocation = channel `creates_receivable=1`. Formula gross owner adalah `total_tendered + total_financed - sale_due = cash_change`. `total_financed <= sale_due`; `cash_change >= 0` dan tidak boleh melebihi total monetary tender. Cash change adalah outflow cash drawer pada sale counter dan boleh berasal dari kelebihan monetary tender non-cash maupun cash sesuai doctrine accounting (`Dr clearing/bank penuh`, `Cr cash` untuk kembalian). Bila tidak ada open drawer/custody cash pada konteks itu, overpayment harus rejected.
- Satu sale V1 menghasilkan maksimum satu `receivable_documents`; beberapa financing allocation rows untuk customer sama boleh digabung asal total exact dan policy snapshot satu dokumen jelas. Financing rows untuk customer berbeda ditolak.

## 12. Payment policy evaluation evidence

Berbeda dari credit-sale policy evaluation, payment posting memiliki operational policy sendiri. Receivables harus mengevaluasi dan menyimpan evidence berikut sebelum commit:

```ts
interface ReceivablePaymentPolicySnapshot {
  collectionContext: 'counter' | 'backoffice';
  multiTenderEnabled: boolean;
  allowedChannelCombinationHash: string;
  overpaymentOutcomePolicy: 'cash_change' | 'rejected' | 'deposit';
  backdatePolicy: {
    maxBackdateDays: number | null;
    requiresApproval: boolean;
    decision: 'allow' | 'deny' | 'require-approval';
    ruleId?: string;
  };
  drawerPolicy: {
    cashDrawerRequired: boolean;
    cashSessionId?: number;
    decision: 'allow' | 'deny';
  };
  reversalPolicy?: {
    requiresApproval: boolean;
    decision: 'allow' | 'deny' | 'require-approval';
    ruleId?: string;
  };
  policyVersionHash: string;
  inputHash: string;
  evaluatedAt: string;
}
```

Snapshot disimpan pada payment document. Denial tidak menjadi financial document; audit error/denied cukup. Approval reference harus transaction-bound pada exact payment payload/reversal payload.

## 13. Service boundary internal

Modul `src/receivables/` yang diusulkan:

- `types.ts` — exact TypeScript contracts, bigint minor, API serializers.
- `sale-credit.ts` — validasi/extension sale posting financed amount dan koordinasi policy/accounting.
- `receivable-service.ts` — invoice creation/open items/payment posting/reversal.
- `allocation.ts` — pure exact arithmetic tender/change/allocation dan invariants.
- `read-models.ts` — open items, detail, exposure global, reminder projection helpers.
- `opening-balance.ts` — contract internal untuk migration-cutover; bukan UI import production.
- `schema-migration.ts` atau `src/db/receivables-migration.ts` — `MIGRATION_0013`.

Business logic tidak tersebar di UI handler.

## 14. API boundary minimum

Semua amount baru dalam API adalah integer minor unit encoded sebagai string agar bigint aman (`"1000000"` = Rp10.000,00). Legacy number fields hanya compatibility sampai exact-money migration selesai; endpoint credit baru tidak boleh menambah float authoritative.

### 14.1 Sale credit extension

`POST /api/sales` existing diperluas tanpa memecah client tunai lama:

```json
{
  "locationId": 1,
  "cashSessionId": 7,
  "idempotencyKey": "sale-...",
  "lines": [{ "itemId": 10, "qty": "1", "unitPriceMinor": "10000000" }],
  "payments": [
    { "channelCode": "cash", "amountMinor": "6000000" },
    { "channelCode": "customer_credit", "amountMinor": "5000000" }
  ],
  "credit": {
    "customerId": "cus_...",
    "dueDate": "2026-12-16",
    "dueDateOverrideReason": null,
    "approvalId": null,
    "approvalCode": null
  }
}
```

Rules:

- `credit` wajib bila ada payment channel `creates_receivable`; dilarang bila tidak ada financing.
- Semua financing channels dalam satu sale V1 harus untuk customer yang sama dan digabung menjadi satu invoice per sale. Multi-customer credit dalam satu sale ditolak.
- Untuk sale dengan financing, client baru wajib memakai exact fields (`qty` decimal string bila fractional diperlukan, `unitPriceMinor`, `amountMinor`); legacy number fields tidak boleh menjadi truth baru untuk piutang. Sale tunai lama tetap diterima dalam shape existing sampai exact-money migration; bila legacy dan exact fields sama-sama ada tetapi berbeda, request ditolak.
- `credit.dueDate` boleh omitted/null untuk memakai resolved default customer→tier→global. Bila user mengisi tanggal berbeda dari default, itu transaction override dan memerlukan permission `sale.credit_due_date.override`; reason wajib bila policy memintanya.
- Response memuat `receivableDocumentId`, `totalTenderedMinor`, `totalFinancedMinor`, `changeMinor`, `journalId`, policy decision/snapshot hash.
- Error harus membedakan validation, unauthorized/forbidden, customer missing/inactive/disabled, due date missing/invalid, policy warn/block, approval required/invalid/expired/payload mismatch, channel combination invalid, drawer missing, settlement missing, accounting mapping missing, idempotency conflict.

### 14.2 Read endpoints

- `GET /api/piutang/open-items?customerId=&originLocationId=&dueBefore=&includePaid=false` — list exact open/partial invoices dalam scope actor. Field: invoice/document no, customer id/name, document date, due date, original/initial/outstanding minor, days overdue exact, origin location, status, source type, last payment date, manual hold summary non-sensitive.
- `GET /api/piutang/customers/:customerId/exposure` — global exposure across locations untuk payment/credit UX: outstanding amount/count, max overdue days, open documents, hold/credit-enabled display state sesuai permission.
- `GET /api/piutang/documents/:id` — source sale/opening reference, allocation/payment history, cancellation/reversal facts, journal id/link, actor/location/device, policy snapshot visible berpermission.
- `GET /api/piutang/payments/:id` — tender/allocation detail, received/recorded times, drawer/backoffice context, settlement metadata, journal id/link, reversal linkage.

### 14.3 Payment endpoints

`POST /api/piutang/payments`:

```json
{
  "customerId": "cus_...",
  "collectionContext": "counter",
  "locationId": 1,
  "deviceId": "dev_...",
  "cashSessionId": 7,
  "receivedAt": "2026-12-05",
  "tenders": [
    {
      "channelCode": "cash",
      "grossMinor": "6000000",
      "changeMinor": "1000000",
      "bankId": null,
      "settlementReference": null
    }
  ],
  "allocations": [
    { "receivableId": "rcv_...", "amountMinor": "3000000" },
    { "receivableId": "rcv_...", "amountMinor": "2000000" }
  ],
  "overpaymentOutcome": "cash_change",
  "settlementReference": null,
  "reason": null,
  "approvalId": null,
  "approvalCode": null,
  "idempotencyKey": "pay-..."
}
```

Server tetap menghitung ulang change/overpayment dan menolak payload yang tidak konsisten. `bankId` wajib bila channel metadata `requires_bank`/custody settlement membutuhkannya; `settlementReference` per tender dipakai untuk non-cash/backoffice, sedangkan top-level `settlementReference` hanya ringkasan/primary reference optional. `overpaymentOutcome` client hanya boleh `none` atau `cash_change`; `rejected` adalah hasil server/denial, dan `deposit` ditolak di V1. `cashSessionId` wajib untuk counter cash atau cash change; backoffice harus null. Response memuat payment id/no, journal id, invoice outstanding setelah commit, replay flag.

`POST /api/piutang/payments/:id/reverse` hanya whole-document reversal:

```json
{
  "reason": "salah alokasi faktur",
  "mirrorOriginalTenders": true,
  "collectionContext": "counter",
  "locationId": 1,
  "deviceId": "dev_...",
  "cashSessionId": 9,
  "approvalId": null,
  "approvalCode": null,
  "idempotencyKey": "payrev-..."
}
```

`collectionContext` harus sama dengan payment asal. Server membangun reversal allocations mirror invoice asal dan reversal tenders mirror net tender asal; client tidak mengirim amount allocation/tender bebas. `cashSessionId` wajib bila ada tender cash-drawer dan harus open pada actor location; backoffice tetap null. Response memuat reversal payment/journal id, reversal tender lines, dan restored outstanding. Tidak ada PATCH/DELETE payment/allocation; substitusi channel/refund berbeda bukan V1.

### 14.4 Opening/migration internal API

Production import UI/endpoint berada di `migration-cutover`, bukan core V1. Core menyediakan internal service contract `createOpeningReceivablesForApprovedBatch` yang dipanggil migration service dalam transaction/flow teraudit. Public API bila nanti dibuka harus memakai `piutang.opening.import`, dry-run/commit terpisah, batch id/checksum/evidence refs, idempotency, dan reconciliation counts.

## 15. UI minimum

### 15.1 Kasir/counter

- Payment dialog menampilkan channel credit jelas sebagai “Kredit / membuat piutang — bukan uang masuk”, tidak sama visual dengan cash/QRIS.
- Customer selector wajib saat credit. Tampilkan credit-enabled/hold state dengan bahasa manusia, exposure global, dan warning/block reason.
- Due date final beserta lineage (`global 10 hari`, `customer`, `tier`, atau `override`) terlihat sebelum posting. Override hanya enabled bila permission.
- Warning policy tidak menghalangi tetapi tercatat; block menawarkan request approval bila tersedia, dengan context payload jelas.
- Setelah posting, receipt/result menunjukkan financed amount terpisah dari uang diterima dan change.

### 15.2 Piutang/backoffice/mobile collection

- `PiutangScreen` diperluas dari reminder-only menjadi open items + payment. Empty/source-unavailable reminder state tetap honest selama migration belum ada; setelah v-next state itu hilang.
- List open items menampilkan invoice no, customer, due date exact, days overdue exact, outstanding exact, origin location, status, last payment. Tidak disembunyikan di hover.
- Payment form mobile-first tanpa horizontal scroll untuk aksi inti: pilih customer, lihat/pilih invoices, isi allocation, pilih tender/channel, isi received_at, pilih counter/backoffice, submit.
- Counter vs backoffice explainer eksplisit; user tidak boleh salah memilih tanpa memahami dampak drawer.
- Detail invoice drill-down ke sale/opening evidence, payment history, journal reference, audit/actor/location/device sesuai permission.
- Reversal action berada di detail payment, reason wajib, konfirmasi jelas, permission-gated.
- Tidak ada tombol “tandai lunas”, edit outstanding, delete invoice/payment, atau deposit fake.

### 15.3 Admin/audit visibility

- Warning/error accounting mapping harus actionable: akun/rule/channel mana yang hilang.
- Audit links membuka journal, approval, sale, opening batch, payment, dan customer policy snapshot.
- Sensitive internal notes/hold reason mengikuti permission; kasir hanya melihat bahasa aman.

## 16. Testing, concurrency, idempotency, edge cases

### 16.1 Test levels wajib

1. **Pure domain/unit**: exact arithmetic sale mixed credit, tender-vs-allocation, overpayment, due-date calculation, derived status, bucket compatibility, policy boundary equality (`>` limit), opening outstanding original-unknown.
2. **Database/integration**: migration `0013` upgrade dari v12 bersih, immutable triggers, FK/check constraints, view outstanding/reminder correctness, rollback journal mismatch.
3. **Service/API**: permission matrix positive/negative, approval request/consume lifecycle, idempotency replay/conflict, drawer/backoffice constraints, audit fields.
4. **Concurrency child-process nyata** sesuai ADR 0012: dua credit sale concurrent pada limit sama; dua payment concurrent ke invoice sama; approval consume exactly-once; payment posting vs invoice cancellation/reversal race.
5. **Accounting reconciliation**: journal balanced; AR debit sale equals invoice initial outstanding; AR credit payment equals allocation; per-customer/origin subledger reconciles to journal; opening batch balanced to `3900`.
6. **UI/browser evidence**: desktop kasir credit sale, warn/block/approval state, counter payment, mobile backoffice payment, invoice detail, reversal confirmation, reminder source available/non-empty.
7. **Regression reminder**: view exists ⇒ service tidak lagi `no_source`; empty database menghasilkan digest empty/`skipped` sesuai engine, bukan unavailable; paid/cancelled/outstanding nol stale outbox menjadi `skipped_paid`/`skipped_cancelled` sesuai semantics existing.

### 16.2 Test vectors minimum

- Owner vector sale: total Rp100.000 + cash Rp60.000 + credit Rp50.000 ⇒ change Rp10.000, financed/outstanding Rp50.000, journal balanced.
- Full credit sale tanpa tender: net tender 0, financed total, no cash drawer impact selain sale session context yang memang ada.
- Partial payment satu invoice, lalu second payment melunasi tepat nol.
- Multi-invoice payment lintas origin location; AR lines memakai origin masing-masing.
- Overpayment counter cash valid sebagai change; overpayment backoffice non-tunai reject.
- Allocation melebihi outstanding, allocation customer lain, allocation nol total, channel credit sebagai tender payment: semua ditolak atomic.
- Equality policy: projected outstanding exactly equal limit ⇒ allowed/warn sesuai action, tidak block karena equality; one minor unit above ⇒ enforcement.
- Due 10 Jan evaluated 11 Jan ⇒ 1 day overdue; H-7/H-1/due-today exact match reminder.
- Backdated received_at berbeda dari recorded_at, audit benar, threshold approval bekerja.
- Retry payment dengan payload sama mengembalikan payment sama; idempotency key sama payload beda conflict.
- Missing AR posting rule/account/counterparty ⇒ sale/payment rollback total.
- Opening invoice original unknown ⇒ original null/flag true, initial outstanding exact, reminder projection tidak crash.

### 16.3 Edge cases eksplisit

- Customer inactive/archived setelah invoice open: payment tetap boleh; credit baru mengikuti policy/customer status lane.
- Customer merge masa depan: outstanding exposure harus mengikuti surviving customer melalui migration/merge lineage; merge tidak boleh menghapus invoice lineage. Detail di customer-credit-policy.
- Sale reversal setelah payment exists: blocked sampai lane refund/settlement memutuskan uang; jangan negative AR.
- Payment reversal pada payment yang sudah direversal: ditolak; hanya satu full reversal per payment.
- Reversal payment yang uangnya sudah masuk settlement/bank mutation: reversal adalah fakta bisnis baru; tidak menghapus evidence settlement asal. Rekonsiliasi exception bila perlu.
- Clock/timezone: due/business dates `YYYY-MM-DD`; `recorded_at` UTC ISO; business timezone location/config default `Asia/Jakarta` untuk reminder.
- Canonical money scale/rounding: semua vector memakai exact minor integer pada scale yang owner-approved; tidak ada floating drift setelah banyak cicilan, dan tidak ada conversion factor tersebar.
- Location scope actor tidak mencakup origin invoice tetapi boleh menagih customer global: baca detail hanya bila permission scope mengizinkan; bila tidak, leak dicegah.
- Payment non-tunai tanpa evidence eksternal: boleh sebagai pencatatan murni sesuai payment doctrine, tetapi settlement reference dan rekonsiliasi status harus jelas; jangan mengaku bank sudah verify.

## 17. Implementation sequencing yang aman

V1 implementation lane, setelah owner gate, sebaiknya serial dalam slice kecil:

1. Owner decision record untuk canonical money scale serta quantity/rate precision yang menyentuh sale contract. Tanpa ini schema/API money tidak boleh harden.
2. Schema `0013` + read model derivation/view + immutable triggers, tanpa UI.
3. Exact allocation/payment domain functions + unit tests.
4. Sale credit integration + policy evaluation + accounting posting + atomicity.
5. Open items/exposure/detail read endpoints + permission matrix.
6. Payment counter/backoffice + journal + drawer integration.
7. Payment reversal narrow path.
8. Reminder exact money adapter minimal + production projection verification; delivery channel tidak berubah.
9. UI kasir/piutang/mobile minimum.
10. Opening-balance service contract internal + migration dry-run fixtures, tanpa production import UI.

Setiap slice harus mempertahankan `npm run verify` hijau dan tidak memakai mock permission/journal untuk acceptance akhir.

## 18. Out of scope eksplisit V1

- Reminder delivery/channel baru di luar integrasi view yang sudah merged.
- Aging bucket configurable/reporting investigasi lanjutan.
- Write-off/potongan pelunasan engine, termasuk allocation type write-off.
- Deposit customer dan overpayment deposit; akun `2200` tidak boleh dipakai tanpa dokumen deposit nyata.
- Retur/refund settlement cash/deposit/potong piutang.
- CRM, pricing/discount/promo, price-level customer.
- Customer-facing reminder/portal/invoice delivery.
- Aktivasi attachment object `receivable_payment`; generic attachment lane menyediakan registry future-reserved, bukan attachment khusus piutang.
- Production migration import UI/cutover execution; hanya contract readiness.
- Manual free-form receivable invoice tanpa sale/opening source.
- Partial edit/delete invoice/payment/allocation.

## 19. Owner decision gates yang masih open + rekomendasi conservative

| Gate | Keputusan yang dibutuhkan | Rekomendasi conservative |
|---|---|---|
| G1 | Apakah whole-payment reversal masuk V1? | **Ya.** Tanpa itu operator tidak punya correction path anti-fraud yang konsisten dengan immutable ledger. |
| G2 | Nama/code channel credit (`customer_credit` atau label lain) | Terima `customer_credit` internal; label UI manusia “Kredit/Piutang”. Yang penting flags behavior exact. |
| G3 | Permission naming final | Pakai dot notation registry current main: `sale.credit_create`, `piutang.payment.create`; jangan hyphen meski docs lama memakai label konseptual hyphen. |
| G4 | Apakah PIN session boleh `piutang.payment.create`? | **Tidak default.** Counter payment piutang sensitif; aktifkan hanya lewat policy owner eksplisit. |
| G5 | Backoffice non-cash tanpa evidence bank | Boleh sebagai pencatatan murni dengan settlement reference/status `unverified`; jangan blocking operasi, tetapi jangan mengklaim verified/reconciled. |
| G6 | Original amount opening tidak tersedia | Simpan nullable + unknown flag; jangan memalsukan original sebagai sisa tanpa penanda evidence. |
| G7 | `rejected` overpayment attempt disimpan? | Jangan sebagai financial document; audit denial/error cukup. Posted document hanya hasil valid. |
| G8 | AR dimension rule migration | Tambahkan/standarkan `originLocationId` untuk AR payment/opening, sedangkan sale tetap mengisi `locationId=origin` sampai rule v-next; jangan memakai collection location sebagai origin. |
| G9 | Reminder exact boundary dan compatibility numeric | **Exact minor adalah primary contract.** Update adapter reminder minimal untuk consume `*_minor`; legacy numeric projection hanya transitional bila owner/exact-money lane menyetujui, deterministic dari exact facts, tanpa hardcoded `/100` sebelum scale final. |
| G10 | Sale cancellation penuh | Deferred. Block cancellation setelah payment; jangan membangun refund/potong piutang diam-diam. |
| G11 | Journal payment backdate memakai `received_at` lewat accounting guard sempit, atau fallback recognition `recorded_at` | **Amend guard sempit.** Ini sesuai keputusan backdating owner dan doctrine tanggal ekonomis; fallback hanya bila owner eksplisit memilih recognition saat dicatat. |
| G12 | Canonical money minor scale | **Scale 2/sen** direkomendasikan karena accounting storage/UI existing dan exact-money plan. Tetapi ini owner gate eksplisit karena approval/policy scale-0-like conflict; implementation tidak boleh harden factor conversion sebelum diputuskan. |
| G13 | Quantity/rate precision yang menyentuh sale origin | Ikuti exact-money lane: rekomendasi quantity scale 6 dan percent scale 6 fractional digits. Receivables tidak memutuskan sendiri; `qty` quantity dan discount/tax rate bukan money minor. |
| G14 | Ownership `receivable_reminder_open_items` | **Receivables-core owns projection.** Reminder consume read-only exact facts; jangan reminder-owned parallel money representation. Koordinasikan sequencing schema dengan exact-money lane. |

## 20. Tension docs yang harus diingat implementation lane

1. Capability map masih menyebut `accounting-core`/`customer-credit-policy` implementation terkunci, padahal current main sudah memuat identity/accounting/reminder implementation. Treat capability map sebagai boundary historis; current source code + spec modul terbaru menang untuk status implementasi.
2. Migration plan D12 lama menyebut POS dulu dan akuntansi menyusul. ADR/spec accounting 2026-12-03 lebih baru: receivables production tidak boleh operational-ledger-only.
3. Docs piutang memakai capability labels `credit-sale`/`receivable-payment`; registry implementation memakai dot notation. Jangan membuat dua permission synonyms yang tercerai-berai.
4. Accounting opening rules memakai `originLocationId`; sale posting rule existing memakai `locationId` untuk AR. Receivables harus memastikan keduanya berarti origin pada sale dan origin invoice pada payment.
5. Migration D7 menyebut warning+block hard boundary; customer policy final lebih umum: action configurable per dimension/level dengan priority exact. Policy spec 2026-12-03 menang.
6. Threat model menyebut customer terverifikasi untuk kredit; customer policy final menyatakan `unverified` warning/informational dan tidak auto-block default. Customer policy final menang; admin dapat memperketat config bila mau.
7. `deposit` disebut sebagai outcome overpayment konseptual, tetapi deposit lane belum ada. Receivables V1 tidak boleh memilih outcome itu atau membuat deposit fiktif.
8. Plan accounting mengizinkan operational backdate dengan permission/policy, tetapi current implementation menolak semua operational backdate kecuali `opening_balance`. Spec ini memilih amendment sempit untuk receivable payment; implementation tidak boleh diam-diam mengabaikan tension ini.
9. Exact-money plan membuktikan konflik scale-2 accounting vs scale-0-like approval/policy. Spec receivables tidak boleh menganggap `minor` final; ia hanya memakai exact integer minor direction dan menjadikan scale owner gate.
10. Payment attachment spec sudah menyiapkan generic evidence tetapi `receivable_payment` masih future reserved. Receivables-core hanya menyimpan settlement reference/status; jangan membangun attachment khusus piutang paralel.

## 21. Acceptance criteria final implementation lane

Implementasi `receivables-core` hanya dapat disebut built bila semua benar:

- credit sale cash/mixed/full membuat invoice, journal, inventory movement, payment allocation, policy snapshot, dan audit atomically;
- open items exact menunjukkan due date, outstanding, days overdue, origin location, dan derived status;
- payment counter/backoffice memenuhi drawer, settlement, allocation, overpayment, backdate, permission, approval, audit, dan journal rules;
- payment reversal whole-document merestore outstanding dengan journal reversal terlink, tanpa mengedit facts asal;
- opening-balance invoice dapat direpresentasikan per dokumen dan terhubung ke batch/journal/evidence;
- `receivable_reminder_open_items` ada sebagai exact projection sehingga reminder tidak lagi `no_source`; adapter consume `*_minor`, dan bucket/paid/cancelled semantics cocok dengan engine merged;
- concurrency/idempotency/multi-process tests membuktikan tidak ada double allocation atau limit race;
- permission negative tests membuktikan server-side enforcement, bukan hidden UI cosmetic;
- money tests membuktikan exact integer minor pada canonical scale owner-approved, no float drift, no REAL baru, serta tidak ada factor-100 mismatch antara policy/receivables/journal/reminder;
- UI/browser evidence mencakup kasir desktop dan mobile backoffice/collection;
- migration v-next upgrade dari schema v12 sukses, rollback/failure atomic, dan `npm run verify` hijau.

## 22. Hal yang sengaja tidak diputuskan sebagai implementasi diam-diam

- Nama fisik final tabel customer sampai lane `customer-credit-policy` merged; yang mengikat adalah contract id/name/version/policy service, bukan nama tabel.
- Mekanisme locking SQLite exact (`BEGIN IMMEDIATE` vs exposure lock row) selama race-free invariant terbukti.
- Format nomor dokumen human-readable (`AR-...`/`PTG-...`) selama immutable, unique, location-aware bila produk menghendaki, dan tidak dipakai sebagai truth finansial.
- Desain visual final UI, selama requirements aksesibilitas/mobile/anti-ambiguity terpenuhi.
- Strategi exact-money migration global untuk legacy sale rows; receivables hanya tidak boleh menambah REAL baru dan harus selaras dengan lane migration itu.

## 23. Postur akhir

Spec ini cukup untuk implementation lane membangun V1 tanpa menebak semantics inti. Bila implementation menemukan konflik baru antara dokumen, lane tidak boleh memilih diam-diam: catat sebagai owner gate, pilih rekomendasi conservative yang menjaga immutable ledger, exact money, server-side permission, atomic journal, dan honest read model.
