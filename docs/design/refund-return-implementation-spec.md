# Retur Penjualan, Refund, dan Retur Pembelian — Implementation Specification

Status: proposed implementation contract; owner gates di bagian 20 belum merupakan approval.

Evidence date: 2026-12-06. Source tree: `232c380` di branch `docs/refund-return-spec`, schema version 12. Dokumen ini docs-only. Tidak ada capability yang disebut NEW di sini boleh dianggap implemented sebelum lane implementasi terpisah, owner gate, TDD, dan verifikasi production-grade selesai.

## 1. Tujuan, otoritas, dan boundary

Owner/admin toko dapat memproses retur penjualan secara teraudit tanpa merusak immutable ledger: qty barang kembali hanya bila layak jual, refund memakai kanal eksplisit, kas keluar masuk perhitungan sesi laci, klaim refund non-tunai tetap `unverified` sampai diverifikasi, dan semua koreksi memakai reversal/counter-entry. Retur pembelian/supplier, deposit pelanggan, potong piutang, dan write-off piutang **tidak** diselundupkan ke V1.

Sumber otoritas:

1. [ADR 0010](../decisions/0010-payment-gate-refund-direction.md): refund nyata, permission-gated, kanal refund dipilih eksplisit, allocation money-out immutable; reversal inventory bukan refund; kanal refund boleh berbeda dari kanal bayar.
2. [Behavior discovery retur](../discovery/behavior/retur-penjualan-pembelian.md): Ketoko menjadi behavioral reference saja. Mode standard berjangkar dokumen asal menjadi model normal; flex/no-anchor adalah exception berisiko, bukan default.
3. [Threat model anti-fraud](threat-model-anti-fraud.md) terutama AC-04/AC-09/AC-17, D7, dan control matrix `Retur/refund`.
4. [Anti-fraud implementation spec](anti-fraud-implementation-spec.md): absent workflow tidak boleh difabrikasi; approval action baru memerlukan adapter permission/payload sendiri.
5. [Payment attachment evidence spec](payment-attachment-evidence-spec.md): attachment bytes bukan pembuktian settlement; object type baru harus diregistrasi eksplisit.
6. [Exact money migration plan](exact-money-migration-plan.md): money target integer minor, quantity/rate exact decimal; jangan menambah `REAL` baru; koordinasi schema version wajib.
7. Source code current-main pada commit evidence di atas. Perbedaan implementation/current behavior dinyatakan eksplisit sebagai pekerjaan baru, bukan parity.

Boundary hard prohibition dari owner prompt:

- Refund bukan kas keluar bebas dan bukan reversal alokasi pembayaran asal secara buta.
- Tidak ada auto-restock barang rusak.
- Tidak ada write-off/potongan piutang yang difabrikasi.
- Tidak ada kolom `REAL` baru.
- Tidak ada campuran semantic retur penjualan dan retur pembelian dalam satu dokumen.

## 2. Capability map

| Module id | Responsibility | Depends on | Status di spec ini |
|---|---|---|---|
| `sales-return-core` | Retur penjualan berjangkar sale asal, remaining returnable qty, condition sellable/damaged, immutable document, reversal whole-document | identity-access, accounting-core, sale/payment/inventory existing | V1 minimum, setelah gate |
| `sales-refund-settlement` | Satu allocation refund eksplisit per return; cash keluar laci atau external repayment claim non-tunai; verification claim | `sales-return-core`, drawer/accounting existing | V1 minimum, single-channel saja |
| `sales-return-approval-audit` | Permission, policy threshold, approval payload exact, four-eyes, location scope, audit/fraud inputs | identity-access | V1 minimum |
| `sales-return-evidence` | Boundary struk database, attachment bukti retur/kerusakan/verifikasi | attachment lane | object types reserved; tidak wajib bytes di V1 |
| `sales-return-unanchored` | Retur tanpa struk/transaksi asal | valuation policy, approval policy, price evidence | deferred/activation-gated |
| `sales-return-advanced-settlement` | Multi-tender refund, deposit pelanggan, potong piutang, exchange terintegrasi | receivables-core/deposits | deferred |
| `purchase-return-core` | Retur ke supplier berjangkar purchase/payable/supplier document | supplier purchasing/payable prerequisites | deferred penuh |
| `refund-claim-reconciliation` | Rekonsiliasi outbound refund terhadap mutasi/provider export | settlement evidence direction extension | sebagian manual V1; rekonsiliasi penuh deferred |

## 3. Keputusan scope V1 vs deferred

### V1 minimum yang boleh diimplementasikan setelah gate

1. Retur penjualan **berjangkar** `sale_documents.ref_id` dan original sale movement line.
2. Partial qty per line, dengan remaining returnable quantity exact dan monoton.
3. Condition per line: `sellable` atau `damaged`.
4. Satu refund allocation per return, channel eksplisit `cash`, `qris`, atau `transfer_debit`/kanal aktif lain yang valid.
5. Cash refund mengurangi expected cash sesi laci; non-cash refund menjadi repayment claim `unverified`.
6. Verification manual terbatas untuk claim non-cash oleh actor berpermission tinggi dengan reference eksternal dan audit.
7. Whole-document reversal untuk retur yang salah, dengan batasan state claim.
8. Approval/threshold/location scope/audit dan input fraud detection deterministik.

### Conditional/activation-gated, bukan default V1

1. Retur tanpa struk (`unanchored`). Schema/API boleh menyiapkan `receipt_mode`, tetapi endpoint harus fail-closed sampai RR-G2/RR-G6/RR-G10 disetujui dan valuation policy nyata.
2. Numeric threshold default. Tidak ada angka hardcode; owner menetapkan matrix approval.

### Deferred tegas

1. Retur pembelian/supplier, RTV, supplier credit, atau potong utang supplier.
2. Refund sebagai deposit pelanggan.
3. Potong piutang pelanggan.
4. Write-off piutang/potongan pelunasan.
5. Exchange terintegrasi dalam satu dokumen. Di V1 exchange adalah dua dokumen terpisah yang dibuat user: retur posted lalu sale baru posted; tidak ada netting otomatis.
6. Multi-tender refund split dalam satu return.
7. Serial/batch/expiry verification, quarantine location, refurbish/liquidation disposition.
8. Reconciliation outbound otomatis/semi-otomatis dari bank mutation atau provider export.

## 4. Current-main facts yang mengikat desain

1. `movements`, `sale_documents`, dan `payment_allocations` immutable melalui trigger no-update/no-delete. Koreksi harus reversal/counter-row.
2. `movements.type` saat ini terbatas pada `sale/purchase/transfer/adjust/bundle_out/reversal`; mengubah CHECK type memerlukan rebuild tabel. V1 karena itu memakai `adjust` positif untuk restock retur dan `reversal` existing untuk reversal restock, dengan link eksplisit di tabel retur.
3. `postReversal` existing membalik seluruh movement pada satu `ref_id` dan hanya inventory-only. Ia bukan refund, bukan pembatal sale finansial, dan tidak boleh dipakai sebagai semantic retur pelanggan.
4. Sale line current-main adalah movement `type='sale'` dengan `ref_id` sama. Tidak ada tabel sale line terpisah; `movements.id` menjadi anchor line V1.
5. `payment_allocations` immutable dan berisi tender claim asal. Row ini tidak boleh “direversal in-place”; refund memakai allocation money-out baru yang menaut optional original allocation.
6. `cash_sessions` saat ini menghitung expected cash dari opening float + cash allocations masuk - change. Implementasi retur wajib mengubah kalkulasi close agar cash refund keluar dan reversal-nya masuk ikut exact.
7. Accounting journal entries immutable, balanced, dan reversal-only. Rule set existing tidak punya `sales_return`; rule/account mapping baru harus additive.
8. COA v7 belum punya akun refund payable. Spec ini mengusulkan `2300 Utang Refund Pelanggan`; owner gate numbering tetap diperlukan.
9. Approval engine sudah menyediakan status lifecycle, canonical payload hash, requester/approver separation, expiry, wrong-attempt lock, exactly-once consume, dan permission `approval.decide.<action_type>`.
10. Authorization dievaluasi server-side dengan location scope dan remote restriction. UI tidak pernah authority.
11. Quantity/money operational legacy masih `REAL`/JS number. Exact-money lane belum selesai; modul baru harus exact-native di boundary dan schema baru tanpa menambah `REAL`.
12. Customer master, receivables-core, deposit customer, supplier document/payable, dan procurement settlement belum ada di main. Settlement yang bergantung padanya tidak boleh difabrikasi.
13. Attachment implementation/object registry belum mencakup retur. Photo/bytes bukan settlement proof dan backup SQLite saat ini tidak mencakup external bytes.
14. Existing sale journal payload tidak disimpan sebagai JSON payload utuh; hanya `payload_hash` yang persisted. Return service tidak boleh bergantung pada payload journal untuk rekonstruksi line; ia memakai operational sale evidence dan menyimpan snapshot exact sendiri.

## 5. Domain model dan istilah

| Istilah | Definisi exact |
|---|---|
| Anchored sales return | Retur yang menaut `reference_sale_ref` dan setiap line menaut `original_movement_id` dari sale itu. |
| Unanchored sales return | Retur tanpa dokumen asal; exception berisiko tinggi, deferred/activation-gated. |
| Original sale movement | Row `movements` type `sale`, qty negatif, `ref_id = reference_sale_ref`. |
| Remaining returnable qty | Qty original minus qty efektif yang sudah diretur dan belum direversal. Dihitung dari snapshot exact return lines, bukan dari saldo stok. |
| Sellable | Barang layak jual kembali; menambah stok lokasi melalui movement adjust positif. |
| Damaged | Barang rusak/tidak layak jual; tidak menambah stok sellable dan tidak membalik COGS/inventory. Disposisi fisik lanjutan berada di luar V1. |
| Refund allocation | Immutable money-out allocation milik return, berisi channel/bank/amount/custody snapshot. Bukan edit/delete payment allocation asal. |
| Cash refund | Allocation pada channel `affects_cash_drawer` + custody `cash_drawer`; langsung mengurangi expected cash. |
| External repayment claim | Allocation non-cash yang menyatakan kewajiban mengembalikan uang melalui kanal eksternal; tetap `unverified` sampai verification event berpermission. |
| Return reversal | Counter-document whole-document yang membalik retur, restock, journal, dan state claim yang masih unverified. Bukan delete/update retur. |
| Exchange | Kompromi operasional dua dokumen terpisah; bukan settlement mode V1. |

## 6. Lifecycle state machine

### 6.1 Sales return document

```text
client draft / approval pending (tidak ada effect bisnis di server)
  └─ POST valid + approval bila diminta ─> POSTED
POSTED ── whole-document reversal valid ──> REVERSED (derived, bukan update status)
```

Invariant:

1. Server tidak menyimpan draft retur sebagai dokumen bisnis. Draft hanya client state atau approval request. Ini mencegah stok/uang “setengah berlaku”.
2. `POSTED` adalah satu-satunya state effect awal. Document row immutable.
3. `REVERSED` bukan mutable status di document row; ia derived dari keberadaan row `sales_return_reversals` yang unique per return.
4. Partial reversal retur tidak ada di V1. Kesalahan partial diselesaikan dengan whole reversal lalu retur baru yang benar.
5. Retur tidak dapat dibuat untuk sale yang original movement-nya sudah memiliki reversal row. Kasus inventory-reversal-existing-vs-refund adalah exception masa depan, bukan ditebak.

### 6.2 Line condition/disposition

```text
sellable ──posting──> restocked to sellable stock (movement adjust +qty)
damaged  ──posting──> no stock movement; evidence/note only; no inventory/COGS reversal
```

`damaged` tidak otomatis menjadi adjustment rusak/hilang/expired. Bila owner nanti menginginkan quarantine/salvage/scrap valuation, itu modul disposition terpisah.

### 6.3 Refund settlement state

```text
cash allocation: POSTED_DRAWER_OUT ──return reversal──> DRAWER_OUT_REVERSED (derived)
external claim:  UNVERIFIED ──verify valid──> VERIFIED
                 UNVERIFIED ──return reversal──> CANCELLED
                 VERIFIED ──X──> tidak boleh dibatalkan sebagai reversal retur V1
```

1. `VERIFIED` berarti actor berpermission tinggi mencatat bahwa reference eksternal tertentu cukup sebagai bukti manual; bukan integrasi bank otomatis.
2. Verification tidak boleh hanya karena ada foto/attachment. Attachment dapat mendukung, tetapi keputusan manual dan audit actor tetap authority.
3. Claim yang sudah verified tidak ikut dibatalkan oleh reversal retur V1 karena uang eksternal sudah keluar. Recovery atas kesalahan tersebut memerlukan sale baru/piutang/deposit/correction lane; deferred.

### 6.4 Retur tanpa struk lifecycle target (deferred)

Target semantic bila nanti diaktifkan: manual line + manual refund price evidence + reason + approval wajib + valuation explicit. Tidak ada cap qty original karena tidak ada anchor; fraud controls harus memakai frequency/value/customer/device signals. V1 menolak mode ini dengan `feature_disabled` kecuali owner mengaktifkan lewat keputusan dan permission `sales_return.unanchored.create` berubah dari reserved-future menjadi active pada implementation lane yang sah.

## 7. Quantity, money, dan remaining returnable exact posture

### 7.1 Canonical numeric contract baru

1. API baru tidak menerima money/quantity/percent sebagai raw JSON number. Semua decimal dikirim sebagai string canonical.
2. Money computed/posted disimpan integer minor IDR scale 2, mengikuti rekomendasi exact-money lane. Nama field memakai `*_minor`.
3. Quantity V1 memakai fixed scale 6, disimpan integer `qty_scaled = coefficient × 10^6`. Input dengan lebih dari 6 digit fraksi ditolak, tidak dibulatkan.
4. Discount percent snapshot memakai scale 6 fractional percent digits. Input/legacy evidence yang tidak representable tidak dibulatkan diam-diam.
5. Tidak ada kolom `REAL` baru. Legacy `movements.qty`, `unit_price`, `discount_percent`, dan `unit_cost` tetap bukti existing sampai exact-money rebuild; modul retur menyimpan snapshot canonical exact di tabel baru.

### 7.2 Legacy evidence conversion

Karena sale existing ditulis sebagai JS number/REAL, return service memakai conversion deterministic `parseExactDecimal(storedNumber)` yang sama dengan exact utility current-main. Snapshot decimal text disimpan di return line sebagai bukti transisi. Ini bukan authority numeric baru berbasis float; ini preservasi exact representation dari evidence legacy yang sudah immutable. Bila exact-money migration mengubah schema, snapshot retur tidak di-backfill atau ditulis ulang.

Legacy eligibility fail-closed:

1. `qty` original harus finite, positif, representable pada scale 6.
2. `unitPrice` dan `discountPercent` harus parseable sebagai decimal canonical; bila tidak representable pada contract scale yang owner setujui, line diberi `legacy_precision_unsupported` dan retur ditolak, bukan dibulatkan.
3. `unitCost` dapat berupa moving-average decimal panjang. Ia disimpan sebagai canonical decimal text agar replay cost original identik dengan algoritma posting sale. Bila exact-money owner nanti memutuskan cleansing cost, return mengikuti snapshot original movement, bukan cost current.
4. Seluruh invariant dokumen sale (`sum allocation = total_paid`, `change = total_paid-total`, keberadaan journal sale) dicek. Kegagalan invariant membuat sale tidak eligible untuk retur otomatis; bukan diperbaiki diam-diam.

### 7.3 Remaining returnable quantity

Untuk original movement `m`:

```text
originalQty(m) = abs(parseExactDecimal(movements.qty))  # qty sale tersimpan negatif
postedReturnedQty(m)   = Σ qty_scaled(seluruh return lines anchored to m) / 10^6
reversedReturnedQty(m) = Σ qty_scaled(lines whose return has a reversal row) / 10^6
effectiveReturnedQty(m) = postedReturnedQty(m) - reversedReturnedQty(m)
remainingQty(m) = originalQty(m) - effectiveReturnedQty(m)
```

Semua penjumlahan memakai integer scaled bigint, bukan float; pembagian `10^6` hanya untuk presentation/API decimal, sedangkan comparison internal tetap integer scaled.

Rule posting:

1. `qty > 0`, scale <= 6, dan tidak melebihi `remainingQty` pada saat commit transaction.
2. Dua line dalam satu return tidak boleh menunjuk `original_movement_id` yang sama.
3. Return lintas lokasi dari sale asal ditolak di V1.
4. Return lintas item atau mengganti item pada line anchored ditolak. Swap/exchange harus dokumen sale terpisah.

### 7.4 Exact refund/valuation formula

Tujuan formula: repeated partial returns tidak drift dan full return tepat membalik nilai line original.

Untuk setiap original line, simpan snapshot `qty`, `unitPrice`, `discountPercent`, `unitCost`. Definisikan fungsi cumulative-target yang meniru exact sale posting:

```text
grossTarget(q)        = roundHalfUp(q × unitPrice, scale=2)
discountTarget(q)     = roundHalfUp((q × unitPrice) × discountPercent / 100, scale=2)
costTarget(q)         = roundHalfUp(q × unitCost, scale=2)
```

Saat return baru menaikkan cumulative returned qty dari `qBefore` ke `qAfter`:

```text
grossReversal    = grossTarget(qAfter)    - grossTarget(qBefore)
discountReversal = discountTarget(qAfter) - discountTarget(qBefore)
refundLine       = grossReversal - discountReversal
costReversal     = sellable ? costTarget(qAfter) - costTarget(qBefore) : 0
```

Sifat wajib:

1. Semua target monoton non-decreasing terhadap qty, sehingga increment tidak negatif.
2. Pada `qAfter = originalQty`, cumulative gross/discount/cost tepat sama dengan perhitungan line sale original.
3. Nilai refund tidak dapat melebihi sisa value line original karena qty dibatasi.
4. `refundLine` disimpan per line sebagai integer minor. Total refund dokumen adalah sum exact line refund.
5. Total refund harus > 0 minor untuk dokumen V1. Edge qty/value yang mathematically rounds to zero ditolak dengan `refund_amount_zero` agar tidak membuat dokumen retur tanpa settlement.
6. Tax mode current-main adalah `none`. Bila sale/journal masa depan mengandung pajak, V1 return service menolak `unsupported_taxed_sale`; tax reversal memerlukan spec lanjutan.

## 8. Refund tender semantics

### 8.1 Allocation, bukan reversal pembayaran asal

1. `payment_allocations` sale asal tetap immutable dan tidak berubah.
2. Return memiliki `refund_allocations` sendiri. V1 exactly one allocation per return; schema boleh mendukung `allocation_no` untuk multi future.
3. Cashier/admin memilih channel refund eksplisit. UI boleh prefill channel pembayaran asal sebagai suggestion, tetapi server tidak menganggap itu reversal wajib.
4. `original_payment_allocation_id` optional dan hanya audit/trace link. Ia tidak menyebabkan amount/channel otomatis dan tidak memberi authority. Bila diisi, allocation tersebut wajib milik `reference_sale_ref`; mismatch ditolak `original_payment_allocation_mismatch`.
5. Amount refund selalu server-computed dari lines V1. Client tidak boleh mengetik nominal arbitrary. Ini mencegah refund menjadi cash-out bebas.

### 8.2 Cash refund constraints

Cash allocation valid hanya bila semua benar pada saat commit:

1. Channel aktif, `affects_cash_drawer=1`, dan custody aktif `cash_drawer`.
2. Tidak ada `bankId` pada cash channel.
3. Ada open cash session pada `locationId + deviceId` actor. Conservative V1 juga mensyaratkan `cash_sessions.cashier_id = actor_user_id`; shared drawer adalah owner gate terpisah.
4. Session id dan custody flags disnapshot ke allocation.
5. Refund tidak boleh membuat expected cash session menjadi negatif. Formula live:

```text
expectedNow = openingFloat
  + cash payment allocations masuk pada session
  - change_amount sale pada session
  - cash refund allocations posted pada session
  + cash-in effects dari sales_return_reversals yang diatribusikan pada session
```

6. Pelanggaran cash availability menghasilkan 409 `insufficient_drawer_cash`; tidak dapat di-approval-kan karena secara fisik kas tidak ada menurut ledger. Bila kas manual nanti ada, modul cash-in/out resmi yang memperbaiki ledger, bukan override refund.
7. Close drawer harus memakai formula yang sama. Ini adalah behavior change wajib dan test regression utama.

### 8.3 Non-cash external repayment claim

1. Channel harus aktif; bila `requires_bank`, `bankId` wajib dan bank aktif. Channel non-cash tidak boleh berkontribusi ke drawer.
2. Posting return mencatat liability pada akun refund payable, bukan langsung mengcredit bank/clearing seolah uang sudah keluar.
3. Claim dibuat dengan status `unverified` atomically bersama allocation.
4. Claim verification V1 manual dan permission-gated. Input wajib: `verificationMethod` (`owner_attestation`, `bank_mutation_reference`, atau `provider_export_reference`), `verificationReference` non-empty, `reason` non-empty, idempotency key. Attachment id optional hanya setelah attachment registry mengakui object type ini.
5. Verification posting journal: debit refund payable, credit asset/clearing sesuai custody snapshot channel. Verification mengubah claim state dengan CAS dari `unverified` ke `verified` dalam transaction yang sama.
6. Claim yang tidak verified tidak boleh dianggap settled dalam laporan, tidak boleh direkonsiliasi sebagai bank out, dan harus muncul dalam open-claim queue.

## 9. Inventory movement exact semantics

1. Line `sellable` membuat satu movement `type='adjust'`, qty positif, `to_loc = return location`, `ref_id = return ref`, `actor_id/device_id` actor return, `unit_cost = unitCost snapshot legacy`, `note` berisi category resmi ringkas. Row ini compatibility projection ke stock legacy.
2. Link authoritative adalah `sales_return_lines.inventory_movement_id`; jangan menyimpulkan retur hanya dari note/ref pattern.
3. Line `damaged` tidak membuat movement dan `inventory_movement_id NULL`.
4. Restock tidak boleh memakai generic permission `inventory.adjust.create` sebagai user-facing authority. Service retur menulis movement setelah `sales_return.create` dan policy return valid; user tidak mendapat adjustment umum hanya karena bisa retur.
5. Stock availability tidak relevan saat restock positif. Pada reversal retur, movement reversal negatif dapat membuat stock turun; bila tidak cukup, reversal ditolak kecuali actor memiliki `inventory.negative_stock.override` dan audit override ditulis.
6. `postReversal` generic harus di-guard: `ref_id` milik `sales_return_documents` atau `sales_return_reversals` tidak boleh direversal lewat endpoint inventory reversal biasa. Error mengarah ke reversal retur domain. Tanpa guard ini, inventory dan money dapat berpisah.
7. Refund tanpa restock tetap valid untuk damaged. Restock tanpa refund tidak valid dalam return V1 karena total refund server-computed dari seluruh line.

## 10. Accounting journal reversal-only semantics

### 10.1 Posting retur

Source type baru: `sales_return`. `sourceId = sales_return:<refId>`, `sourceEventVersion=1`. Posting harus balanced dalam transaction yang sama dengan document, movement, allocation, claim, approval consume, dan audit.

Slots yang dipakai:

| Slot | Akun usulan | Pakai |
|---|---|---|
| `sale.revenue` | `4000 Penjualan` | debit gross reversal |
| `sale.discount` | `4100 Diskon Penjualan` | credit discount reversal bila > 0 |
| `inventory.asset` | `1200 Persediaan` | debit cost reversal sellable |
| `sale.cogs` | `5000 COGS` | credit cost reversal sellable |
| `sale.asset.cash` | `1000 Kas Laci` | credit cash refund |
| `refund.payable` | `2300 Utang Refund Pelanggan` baru | credit non-cash claim |

Bentuk journal V1 tax-none:

```text
Dr sale.revenue                 sum(grossReversal)
  Cr sale.discount              sum(discountReversal)       [bila > 0]
  Cr sale.asset.cash            cashRefundMinor             [bila cash]
  Cr refund.payable             externalRefundMinor         [bila non-cash]
Dr inventory.asset              sum(costReversal sellable)  [bila > 0]
  Cr sale.cogs                  sum(costReversal sellable)
```

Karena `refundTotal = grossReversal - discountReversal` dan allocation sum sama dengan refund total, journal balanced exact. Damaged line tetap membalik revenue/refund tetapi tidak membuat pasangan inventory/COGS.

Dimensions minimum:

1. inventory/COGS: `itemId`, `locationId`, `sourceLineId` return line id atau inventory movement id yang deterministic.
2. cash: `locationId`, `cashSessionId`.
3. payable: `locationId`, `paymentChannelCode`, `bankId` bila ada.
4. revenue/discount: `locationId`.

### 10.2 Verification claim

Source type baru: `sales_return_refund_clearing`. Posting whole-claim:

```text
Dr refund.payable                    claim amount
  Cr sale.asset.bank                 amount  [custody bank_direct]
  # atau
  Cr sale.asset.clearing             amount  [custody provider_custody]
```

Dimensions: `locationId`, `paymentChannelCode`, `bankId` bila ada, `transferReference = verificationReference`, `sourceLineId = refund allocation id`.

### 10.3 Return reversal

Reversal retur membuat journal inverse penuh dari journal retur dengan `reversal_of` menunjuk journal retur. Ini bukan edit/delete dan tidak boleh menjadi correction bebas. Bila claim sudah verified, reversal ditolak sebelum journal dibuat. Verification journal yang sudah ada tidak direversal diam-diam; recovery deferred.

Cash refund reversal V1 hanya valid selama `cash_session_id` pada refund allocation asal masih open. Server menurunkan session reversal dari allocation asal; client tidak boleh memilih session lain. Bila session asal sudah closed, reversal cash ditolak `return_reversal_session_closed`, karena membalik dimensi session yang sudah immutable-closed atau memindahkan cash-in ke session lain akan membuat journal/drawer evidence tidak exact. Recovery setelah close memerlukan cash/accounting correction lane owner-approved dan tetap deferred.

Inventory reversal rows dibuat sebagai movement type `reversal` dengan `reversal_of` movement restock. Accounting inverse journal membalik inventory/COGS secara penuh; jangan juga memposting inventory reversal terpisah yang double-count.

## 11. Approval, threshold, four-eyes, location scope, audit, fraud inputs

### 11.1 Permission keys proposal

| Key | Status proposal | remoteRestricted | Responsibility |
|---|---|---|---|
| `sales_return.read` | active | false | read returnable sale, return list/detail, claim queue sesuai scope |
| `sales_return.create` | active | false | create anchored return tanpa settlement sensitif |
| `sales_return.refund.cash` | active | false | create return dengan cash allocation |
| `sales_return.refund.external` | active | false | create return dengan non-cash external claim |
| `sales_return.reverse` | active | true | reverse whole posted return |
| `sales_return.claim.verify` | active | true | verify external repayment claim manual |
| `sales_return.unanchored.create` | reserved-future | true | activation-gated no-receipt return |
| `approval.decide.sales_return.create` | active | true | decide return creation exceptions |
| `approval.decide.sales_return.reverse` | active | true | decide return reversal exceptions |
| `approval.decide.sales_return.claim.verify` | active | true | decide claim verification exceptions bila policy meminta |

Semua key harus masuk `permission-registry`, route coverage, domain coverage, dan PIN-session allowlist hanya untuk permukaan kasir yang owner setujui. Jangan memberi cashier default role semua key secara implisit; role seed/assignment adalah gate owner.

### 11.2 Policy dan approval action types

Action types:

1. `sales_return.create`
2. `sales_return.reverse`
3. `sales_return.claim.verify`

Policy metrics minimum: `amount_minor` untuk nilai refund/claim, `quantity_scaled` untuk qty line maksimum, `line_count` bila rule engine mendukung. Deny rules tetap hard deny dan tidak dapat di-approval-kan. Approval request canonical payload berisi seluruh input business yang berpengaruh:

```json
{
  "actionType": "sales_return.create",
  "receiptMode": "anchored",
  "referenceSaleRef": "1/JL/LOC/1226",
  "locationId": 1,
  "cashSessionId": 7,
  "reasonCategory": "defective",
  "reasonNote": "teks",
  "lines": [
    {
      "originalMovementId": 123,
      "itemId": 45,
      "qty": "1.000000",
      "condition": "sellable",
      "grossReversalMinor": "1000000",
      "discountReversalMinor": "0",
      "refundMinor": "1000000"
    }
  ],
  "refund": {
    "channelCode": "cash",
    "bankId": null,
    "amountMinor": "1000000",
    "custody": "cash_drawer"
  }
}
```

Hash dihitung identical saat request dan consume di dalam posting transaction. Perubahan qty, condition, channel, bank, session, computed refund amounts, reason, atau source sale invalidates approval. `costReversalMinor`/HPP sengaja tidak masuk approval payload karena approval queue dapat dibaca actor tanpa `inventory.cost.read`; cost deterministic dari immutable original movement + qty, sehingga tetap tertutup oleh hash input dan direcompute server saat consume.

Approval semantics:

1. Missing permission atau `require-approval` policy menghasilkan 403 `APPROVAL_REQUIRED` dengan draft approval normalized, mengikuti pola sale price override.
2. Hard deny menghasilkan 403 `policy_denied` dan tidak menawarkan draft.
3. Requester tidak boleh memutus approval sendiri; approver memerlukan `approval.decide.<actionType>` dan location scope yang sama/tercakup.
4. Approval one-time, expiry, wrong-attempt lock, live session/device revalidation, consume atomically dalam business transaction.
5. Conservative activation recommendation: selama pilot, semua cash refunds dan semua reversal/verification memerlukan approval sampai owner menetapkan threshold numerik. Ini rekomendasi, bukan default diam-diam.
6. Implementation wajib menambah `CANONICAL_APPROVAL_PAYLOAD_VALIDATORS` eksplisit untuk ketiga action retur. Validator baru mengikuti exact fixed-scale decimal strings pada spec ini dan tidak boleh melonggarkan validator `sale.price_override` existing; tanpa validator ini approval request ditolak `unsupported approval action type`, yang benar fail-closed tetapi berarti fitur belum implemented.

### 11.3 Audit events minimum

| Action | Object | Wajib berisi |
|---|---|---|
| `sales_return.posted` | `sales_return_document` | ref, sale ref, actor/device/location/session, refund total minor string, line count, settlement channel/custody, approval id bila ada; cost/HPP total tidak dimasukkan |
| `sales_return.approval_used` | `sales_return_document` | approval id, ref, total refund |
| `sales_return.reversed` | `sales_return_reversal` | return ref/id, reason, journal reversal id, cash session bila cash-in |
| `refund_claim.verified` | `refund_repayment_claim` | allocation id, method, reference hash/reference bounded, actor, verification journal id |
| `refund_claim.verify_denied` | claim/route | reason kategori aman, tanpa secret atau attachment bytes |
| `sales_return.create_denied` | route/domain object | permission/policy/validation category aman |

Audit `after_json` memakai amount minor string, qty scaled string, dan id/hash; tidak menyimpan credential, approval code plaintext, attachment bytes, atau HPP kepada actor yang tidak berhak. HPP/cost hanya muncul di audit/domain detail bila permission doctrine mengizinkan; UI fraud harus menghormati `inventory.cost.read`.

### 11.4 Fraud detection inputs, bukan fabricated alerts

Modul anti-fraud dapat menggunakan input berikut setelah return implementation ada:

1. Frequency/value return per actor, device, location, session, item, dan original sale ref.
2. Cash refund ratio per session dan proximity ke close drawer.
3. Refund channel berbeda dari seluruh channel pembayaran asal.
4. Return setelah price override/discount pada sale asal.
5. Approval requester↔approver pair berulang untuk high-value return.
6. Damaged ratio tinggi per item/actor; damaged tanpa note/attachment.
7. Open external claims aging atau verification reference duplikat.
8. Return reversal setelah restock sudah terjual/negative stock override.
9. Round-amount atau repeated small-value returns.
10. Sale ref tidak eligible/legacy invariant attempts, karena probing data lama bisa menunjukkan misuse.

Customer-centric serial-returner patterns dari reverse-logistics skill tidak dapat dibangun V1 karena customer master/history belum ada. Jangan membuat alert customer palsu.

## 12. Attachment dan receipt evidence boundary

1. “Dengan struk” berarti reference database ke sale posted, bukan foto struk. Foto struk tidak membuat sale ada dan tidak mengubah remaining qty.
2. Attachment object types future-reserved: `sales_return_document`, `refund_allocation`, `refund_repayment_claim`. `supplier_purchase_return` boleh dicadangkan hanya dalam registry future, tetapi tidak dipakai V1.
3. Attachment spec existing harus diamendemen owner-approved sebelum upload object type baru diaktifkan. Spec ini tidak diam-diam memperluas object registry.
4. Bukti damaged berupa note wajib V1. Photo attachment requirement menunggu attachment lane dan threshold owner; bila belum ada implementasi attachment, UI tidak boleh memalsukan field upload wajib.
5. Verification claim dapat mencantumkan attachment id di masa depan, tetapi verification authority tetap actor + reference + audit. Photo/bytes tidak pernah auto-verify settlement.
6. Backup current-main SQLite `VACUUM INTO` tidak mencakup external attachment bytes. Ini tension dokumentasi: claim evidence yang bergantung pada bytes eksternal belum punya continuity/restore parity.

## 13. Retur pembelian/supplier — deferred boundary

Retur pembelian **tidak masuk V1**. Alasannya bukan sekadar belum ada UI: current-main hanya memiliki movement purchase inventory-level. Tidak ada supplier master production, purchase document immutable dengan settlement allocations, payable/open item supplier, RTV disposition, atau receive/warehouse state. Membuat “retur pembelian” sebagai adjustment stok negatif akan mencampur inventory adjustment dengan supplier settlement dan mengarang utang/deposit supplier.

Prerequisite minimum sebelum spec implementasi purchase return:

1. Supplier/counterparty purchasing master dan purchase document dengan line id immutable.
2. Settlement purchase original: cash/bank/provider/supplier deposit/credit explicit.
3. Supplier payable/deposit ledger atau account mapping yang benar.
4. Return-to-vendor disposition semantics: shipped back, credit note, replacement, damaged claim.
5. Inventory outbound reversal/adjustment exact dan journal supplier-side.

Hingga prerequisite itu ada, barang rusak dari supplier tidak boleh diproses sebagai retur pembelian di modul ini. Jalan operasional sementara adalah adjustment inventory existing berpermission dengan reason kategori yang benar, tanpa menyebutnya supplier refund/credit.

## 14. Schema proposal v-next

Schema version final tidak boleh diasumsikan `v13`. Current main adalah v12 dan exact-money lane juga merencanakan v13+. Implementation lane harus berkoordinasi: bila exact-money v13 merged dulu, return menjadi v14; bila return dulu, exact-money rebase. Migration additive dan transactional; tidak drop/rebuild immutable existing tables di lane ini.

### 14.1 COA additive

```sql
INSERT INTO accounting_accounts(code, name, type, normal_balance, allow_manual_posting, is_system, active)
VALUES ('2300', 'Utang Refund Pelanggan', 'liability', 'credit', 0, 1, 1);
```

Posting rule lines untuk `sales_return` memetakan slot pada §10.1; rule lines untuk `sales_return_refund_clearing` memetakan slot pada §10.2. Bila code `2300` sudah dipakai di installation owner, migration harus fail-closed dan meminta owner remap, bukan reuse akun lain diam-diam.

### 14.2 Document reference codes

`nextDocumentRef` current-main hanya mengenal `JL/BL/TR`. Implementation lane menambah type code additive:

| Code | Document |
|---|---|
| `RJ` | sales return posted |
| `RV` | sales return reversal |

Format tetap `<seq>/<type>/<location>/<periode>` mengikuti convention existing. Sequence dipakai sebagai bukti operasional, bukan authority hash/id; semantic parser tidak boleh menebak type di luar registry ini.

Implementation detail wajib: helper ref untuk `RJ/RV` tidak boleh hanya menghitung `movements` seperti helper lama, karena damaged-only return tidak memiliki movement. Sequence harus menghitung union ref pada `movements`, `sales_return_documents`, dan `sales_return_reversals` untuk type/location/periode yang sama, atau memakai tabel sequence eksplisit. Unique constraint tetap defense terakhir, tetapi collision bukan mekanisme sequencing normal.

### 14.3 Tables

```sql
CREATE TABLE sales_return_documents (
  id TEXT PRIMARY KEY,
  ref_id TEXT NOT NULL UNIQUE,
  receipt_mode TEXT NOT NULL CHECK (receipt_mode IN ('anchored','unanchored')),
  reference_sale_ref TEXT REFERENCES sale_documents(ref_id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  reason_category TEXT NOT NULL CHECK (reason_category IN (
    'customer_changed_mind','defective','wrong_item','pricing_error','expired','other'
  )),
  reason_note TEXT NOT NULL,
  refund_total_minor INTEGER NOT NULL CHECK (refund_total_minor > 0),
  inventory_cost_total_minor INTEGER NOT NULL CHECK (inventory_cost_total_minor >= 0),
  journal_id TEXT NOT NULL UNIQUE REFERENCES accounting_journal_entries(id),
  approval_id TEXT REFERENCES approvals(id),
  payload_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((receipt_mode = 'anchored') = (reference_sale_ref IS NOT NULL))
);

CREATE TABLE sales_return_lines (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES sales_return_documents(id),
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  original_movement_id INTEGER REFERENCES movements(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled > 0),
  qty_text TEXT NOT NULL,
  unit_price_text TEXT NOT NULL,
  discount_percent_text TEXT NOT NULL,
  unit_cost_text TEXT,
  gross_reversal_minor INTEGER NOT NULL CHECK (gross_reversal_minor >= 0),
  discount_reversal_minor INTEGER NOT NULL CHECK (discount_reversal_minor >= 0),
  refund_minor INTEGER NOT NULL CHECK (refund_minor >= 0),
  cost_reversal_minor INTEGER NOT NULL CHECK (cost_reversal_minor >= 0),
  condition TEXT NOT NULL CHECK (condition IN ('sellable','damaged')),
  inventory_movement_id INTEGER UNIQUE REFERENCES movements(id),
  inspection_note TEXT,
  UNIQUE(return_id, line_no),
  UNIQUE(return_id, original_movement_id),
  CHECK (refund_minor = gross_reversal_minor - discount_reversal_minor),
  CHECK ((condition = 'sellable') = (inventory_movement_id IS NOT NULL))
);

CREATE TRIGGER sales_return_lines_anchor_validate
BEFORE INSERT ON sales_return_lines
BEGIN
  SELECT RAISE(ABORT, 'sales return line anchor mismatch')
  WHERE EXISTS (
    SELECT 1
    FROM sales_return_documents d
    WHERE d.id = NEW.return_id
      AND (
        (
          d.receipt_mode = 'anchored'
          AND (
            NEW.original_movement_id IS NULL
            OR NOT EXISTS (
              SELECT 1 FROM movements m
              WHERE m.id = NEW.original_movement_id
                AND m.ref_id = d.reference_sale_ref
                AND m.type = 'sale'
                AND m.item_id = NEW.item_id
            )
          )
        )
        OR (d.receipt_mode = 'unanchored' AND NEW.original_movement_id IS NOT NULL)
      )
  );
END;

CREATE TABLE refund_allocations (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES sales_return_documents(id),
  allocation_no INTEGER NOT NULL CHECK (allocation_no > 0),
  original_payment_allocation_id INTEGER REFERENCES payment_allocations(id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  custody_snapshot TEXT NOT NULL CHECK (custody_snapshot IN ('cash_drawer','bank_direct','provider_custody')),
  affects_cash_drawer_snapshot INTEGER NOT NULL CHECK (affects_cash_drawer_snapshot IN (0,1)),
  settlement_kind TEXT NOT NULL CHECK (settlement_kind IN ('drawer_cash_out','external_repayment_claim')),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(return_id, allocation_no),
  UNIQUE(return_id) -- V1 exactly one allocation; remove/relax only in multi-tender migration
);

CREATE TABLE refund_repayment_claims (
  id TEXT PRIMARY KEY,
  refund_allocation_id TEXT NOT NULL UNIQUE REFERENCES refund_allocations(id),
  status TEXT NOT NULL CHECK (status IN ('unverified','verified','cancelled')),
  verification_method TEXT CHECK (verification_method IN ('owner_attestation','bank_mutation_reference','provider_export_reference')),
  verification_reference TEXT,
  verification_reason TEXT,
  verified_by_user_id TEXT,
  verified_at TEXT,
  verification_journal_id TEXT REFERENCES accounting_journal_entries(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (
    (
      status = 'verified'
      AND verification_method IS NOT NULL
      AND verification_reference IS NOT NULL
      AND verification_reason IS NOT NULL
      AND verified_by_user_id IS NOT NULL
      AND verified_at IS NOT NULL
      AND verification_journal_id IS NOT NULL
    )
    OR (
      status IN ('unverified','cancelled')
      AND verification_method IS NULL
      AND verification_reference IS NULL
      AND verification_reason IS NULL
      AND verified_by_user_id IS NULL
      AND verified_at IS NULL
      AND verification_journal_id IS NULL
    )
  )
);

CREATE TABLE sales_return_reversals (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL UNIQUE REFERENCES sales_return_documents(id),
  ref_id TEXT NOT NULL UNIQUE,
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  reason TEXT NOT NULL,
  journal_id TEXT NOT NULL UNIQUE REFERENCES accounting_journal_entries(id),
  approval_id TEXT REFERENCES approvals(id),
  payload_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX sales_return_documents_sale_idx ON sales_return_documents(reference_sale_ref);
CREATE INDEX sales_return_lines_original_movement_idx ON sales_return_lines(original_movement_id);
CREATE INDEX refund_allocations_original_payment_idx ON refund_allocations(original_payment_allocation_id);
CREATE INDEX refund_repayment_claims_status_idx ON refund_repayment_claims(status);
```

Catatan DDL implementasi:

1. Trigger `sales_return_lines_anchor_validate` adalah defense-in-depth database. Service tetap wajib memvalidasi anchor, item, qty, dan sale eligibility sebelum insert agar error taxonomy client tidak berubah menjadi SQLite error generik.
2. Immutable triggers no-update/no-delete wajib untuk `sales_return_documents`, `sales_return_lines`, `refund_allocations`, `sales_return_reversals`.
3. `refund_repayment_claims` adalah state table mutable terbatas. Trigger update harus menolak perubahan `id`, `refund_allocation_id`, `created_at`, dan perubahan status di luar transition resmi. Semua transition lewat service beraudit.
4. `UNIQUE(return_id)` pada allocation adalah constraint V1 sengaja ketat. Menghapusnya untuk multi-tender adalah migration semantic future, bukan tweak diam-diam.
5. Semua money integer minor bigint-safe; qty scaled integer. Tidak ada `REAL`.

### 14.4 Service posting algorithms

#### Create anchored return

1. HTTP/service boundary menolak unknown keys, raw JSON number untuk decimal, qty <= 0, condition unknown, duplicate line, allocation input berisi amount, dan receiptMode selain `anchored` selama unanchored disabled.
2. Preflight approval bila ada mengikuti approval service existing di luar business transaction; denial evidence yang memang harus commit mengikuti pola sale. Authorization/policy dasar dievaluasi server-side.
3. Di dalam write transaction `executePosting`, service membaca ulang sale document, original movements, payment allocations, sale journal, prior return lines/reversals, channel/bank/custody aktif, dan open drawer session. Tidak ada data preview client yang menjadi authority.
4. Service memvalidasi location, sale eligibility, original allocation link, remaining qty exact, cost evidence untuk sellable, tax-none, channel permission/capability, drawer session/cash availability, dan policy. Hard fail sebelum side effect.
5. Approval consume terjadi dalam transaction yang sama setelah payload canonical current direcompute; payload drift → `approval payload mismatch` dan rollback.
6. Generate `RJ` ref sesuai §14.2. Untuk setiap sellable line insert movement adjust positif existing dengan deterministic child idempotency key; damaged line tidak insert movement.
7. Build sales-return journal exact sesuai §10.1. `postBusinessDocument` dipanggil dengan `sourceId` return ref dan `businessWrite` yang memakai `journalId` untuk insert `sales_return_documents`, lines, allocation, claim bila non-cash, dan audit business. Semua commit/rollback bersama.
8. Response service membaca row yang baru commit. Idempotent replay tidak menulis ulang apa pun dan mengembalikan result original.

#### Reverse return

1. Validasi permission/policy/approval preflight, lalu di write transaction baca ulang return, lines, allocation, claim, reversal existing, session, dan stock current.
2. Tolak bila sudah reversed, claim verified, atau cash allocation session asal sudah closed. Untuk cash reversal, gunakan session allocation asal yang masih open.
3. Consume approval bila ada. Generate `RV` ref. Untuk setiap restock movement insert movement type `reversal` dengan qty inverse dan `reversal_of` movement restock; negative stock rule/audit mengikuti §9.
4. Post inverse journal penuh dengan `reversal_of` journal retur. `businessWrite` insert `sales_return_reversals`, menandai claim unverified menjadi `cancelled` bila ada, dan menulis audit. Unique constraints/CAS failure membatalkan semua.
5. Verified claim atau closed cash session tidak diberi partial effect; caller menerima conflict aman.

#### Verify repayment claim

1. Validasi permission/policy, method enum, reference/reason non-empty, attachmentId hanya bila registry attachment sudah mengakui object type; non-null attachment sebelum itu ditolak validation.
2. Di write transaction baca allocation+claim+channel custody snapshot. Build verification journal sesuai §10.2.
3. Post journal dengan `businessWrite` yang melakukan satu CAS update `unverified → verified` berisi method/reference/reason/actor/time/journal id. Bila CAS `changes != 1`, throw `claim_not_unverified` sehingga journal rollback.
4. Audit verification dan response dibuat dari row final. Verification tidak boleh menulis settlement evidence masuk atau mengubah payment allocation sale asal.

## 15. API contract minimum

Semua amount minor/qty adalah decimal string di JSON. Error mengikuti taxonomy existing: 400 validation snake_case, 403 forbidden/policy_denied/APPROVAL_REQUIRED, 404 not_found, 409 conflict/state errors. Response tidak membocorkan HPP ke actor tanpa `inventory.cost.read`.

### 15.1 `GET /api/sales/returnable?refId=<url-encoded sale ref>`

Permission: `sales_return.read` + location scope sale. Query parameter dipakai karena `ref_id` operational current-main mengandung slash (`1/JL/...`); path parameter wajib tidak dibiarkan ambigu. Client mengirim nilai exact yang sudah di-url-encode.

Response 200:

```json
{
  "sale": {
    "refId": "1/JL/LOC/1226",
    "locationId": 1,
    "createdAt": "iso",
    "totalMinor": "1000000",
    "totalPaidMinor": "1000000",
    "changeMinor": "0",
    "payments": [{"allocationId": 9, "channelCode": "cash", "bankId": null, "amountMinor": "1000000"}],
    "eligibility": {"status": "eligible", "reasons": []}
  },
  "lines": [{
    "originalMovementId": 123,
    "itemId": 45,
    "sku": "ABC",
    "name": "Item",
    "originalQty": "2.000000",
    "returnedQty": "0.500000",
    "remainingQty": "1.500000",
    "unitPrice": "5000.00",
    "discountPercent": "0.000000",
    "eligibility": {"status": "eligible", "reasons": []}
  }]
}
```

`eligibility.reasons` machine-safe seperti `sale_already_inventory_reversed`, `legacy_precision_unsupported`, `missing_cost_evidence`, `unsupported_taxed_sale`, `location_scope_mismatch`. Error 404 memakai `not_found` generik bila actor tidak berhak mengetahui existence.

### 15.2 `POST /api/sales-returns`

Permission base `sales_return.create`; plus channel permission sesuai settlement atau approval exact.

Request anchored V1:

```json
{
  "idempotencyKey": "client-uuid",
  "receiptMode": "anchored",
  "referenceSaleRef": "1/JL/LOC/1226",
  "locationId": 1,
  "cashSessionId": 7,
  "reasonCategory": "defective",
  "reasonNote": "barang tidak berfungsi",
  "lines": [{"originalMovementId": 123, "qty": "1.000000", "condition": "sellable", "inspectionNote": "segel utuh"}],
  "refund": {"channelCode": "cash", "bankId": null, "originalPaymentAllocationId": 9},
  "approval": {"approvalId": "apr...", "code": "123456"}
}
```

Response 201:

```json
{
  "returnId": "srt_...",
  "refId": "1/RJ/LOC/1226",
  "status": "posted",
  "refundTotalMinor": "1000000",
  "journalId": "jrn_...",
  "lines": [{"lineId": "srl_...", "remainingQtyAfter": "0.500000"}],
  "refundAllocation": {"id": "rfa_...", "settlementKind": "drawer_cash_out", "amountMinor": "1000000"},
  "claim": null,
  "idempotentReplay": false
}
```

`inventoryCostTotalMinor` dan cost per line tidak ada di response default. Field itu boleh ditambahkan hanya pada detail/read response untuk actor dengan `inventory.cost.read`; create response cashier tidak pernah membocorkannya.

Errors minimum: `sale_not_eligible` 409, `return_qty_exceeded` 409, `legacy_precision_unsupported` 409, `insufficient_drawer_cash` 409, `drawer_session_required` 409, `channel_inactive` 400, `approval payload mismatch`/conflict taxonomy existing, `feature_disabled` 403 untuk unanchored.

### 15.3 `GET /api/sales-returns` dan `/api/sales-returns/:id`

List memakai keyset pagination `(createdAt,id)`; filter `locationId`, `status` (`posted|reversed`), `settlementKind`, `claimStatus`. Detail menyertakan original sale, lines, allocation, claim, journal id, reversal chain, attachment ids future. List tidak mengembalikan cost/HPP kecuali actor punya `inventory.cost.read`.

### 15.4 `POST /api/sales-returns/:id/reversal`

Request: `idempotencyKey`, `reason`, optional `approval`. Permission `sales_return.reverse`. Client tidak mengirim `cashSessionId`; untuk cash reversal server menurunkan dan memvalidasi session dari allocation asal sesuai §10.3.

Validasi: return posted, belum reversed, claim bukan verified, cash session asal masih open bila allocation cash, reversal inventory tidak menyebabkan negative stock tanpa override, location scope valid. Response berisi reversal id/ref, journal id, inventory reversal movement ids, claim state.

### 15.5 `GET /api/refund-repayment-claims`

Permission `sales_return.read`; untuk company-wide perlu scope/permission owner sesuai doctrine. Filter `status`, `locationId`, aging bucket optional computed. Queue open default.

### 15.6 `POST /api/refund-repayment-claims/:id/verify`

Permission `sales_return.claim.verify`; optional approval bila policy. Request exact:

```json
{
  "idempotencyKey": "uuid",
  "verificationMethod": "bank_mutation_reference",
  "verificationReference": "mutasi bank/ref tanggal",
  "reason": "owner memeriksa mutasi",
  "attachmentId": null
}
```

Response: status `verified`, verification journal id. Errors: `claim_not_unverified` 409, `claim_allocation_mismatch` 409, validation reference kosong 400, remote restricted 403.

## 16. UI kasir/admin minimum dan states

### 16.1 Cashier return flow

1. Entry `Retur Penjualan` dari kasir. Permission tidak ada → empty state: “Akun ini tidak punya izin membuat retur.”
2. Lookup sale by ref. States:
   - idle/empty: “Masukkan atau scan nomor struk untuk memulai retur.”
   - loading: `role="status"` “Memuat struk…”
   - not found/error: banner `role="alert"` tanpa detail rahasia.
   - ineligible: tampilkan reason manusia dan blokir input, bukan silent disable.
3. Line table menampilkan item, qty original, qty sudah diretur, remaining, input qty, condition selector. Cost/HPP tidak ditampilkan.
4. Refund estimate server-derived/exact. Client tidak melakukan arithmetic authority; bila menghitung preview, hasil harus divalidasi server dan mismatch diperlakukan stale state.
5. Settlement selector eksplisit. Copy non-cash: “Refund non-tunai dicatat sebagai klaim pembayaran eksternal sampai diverifikasi; bukti foto tidak otomatis memverifikasi.”
6. Cash settlement: bila no open session atau insufficient cash, tombol disabled dengan reason; jangan mengizinkan submit yang pasti gagal.
7. Submit states: idle, posting (`Menyimpan retur…`, disabled), success immutable receipt/return ref, approval-required modal, error banner.
8. Approval modal menampilkan payload yang akan disetujui dalam bahasa manusia: item/qty/condition/refund/channel/location/reason. Approval code plaintext hanya tampil sekali sesuai existing approval doctrine.
9. Empty line state: “Pilih minimal satu item retur.” Validation per line inline; qty lebih dari remaining ditandai sebelum submit.

### 16.2 Admin/backoffice minimum

1. Return list dengan filter status/location/settlement/claim. Empty: “Tidak ada retur pada filter ini.” Loading/error states mengikuti admin screens existing.
2. Detail menampilkan chain: sale → return → movement/journal → allocation/claim → reversal bila ada. HPP hanya bila permission.
3. Open claims queue menampilkan amount, channel, bank, age, reference sale/return, actor. Empty: “Tidak ada klaim refund non-tunai terbuka.”
4. Verify form wajib method/reference/reason; submit busy `Memverifikasi…`; sukses menampilkan journal id; error banner.
5. Reversal form hanya eligible state; verified claim menampilkan penjelasan blocked, bukan tombol yang tampak bisa.
6. Semua remote-restricted actions disembunyikan/dinonaktifkan bila actor remote tidak punya `remote.admin`; server tetap enforcement akhir.

## 17. Concurrency, idempotency, dan atomicity

1. Posting return memakai `executePosting`/posting request canonical payload. Replay key identical mengembalikan dokumen original dengan `idempotentReplay=true`; key sama payload berbeda → 409 `idempotency key conflict`.
2. Seluruh effect berada dalam satu write transaction: consume approval, return document/lines, inventory movements, refund allocation, claim, journal, audit. Kegagalan apa pun rollback semua.
3. Preflight approval boleh di luar transaction untuk evidence wrong-attempt, tetapi consume + recomputation qty/price/policy/stock/session/cash availability wajib di dalam transaction.
4. SQLite write lock serializes competing returns. Remaining qty tetap dibaca ulang di dalam transaction; jangan percaya preview.
5. Reversal memakai unique `return_id`; concurrent reversal kedua menerima conflict/replay truthful.
6. Claim verify memakai CAS `WHERE status='unverified'`; concurrent verifier kedua menerima `claim_not_unverified`.
7. Drawer close dan refund race diselesaikan oleh write ordering: bila close commit dulu, refund gagal no open session; bila refund commit dulu, close harus memasukkan refund.
8. Child idempotency keys deterministic: `<returnKey>:line:<n>:inventory`, `<returnKey>:allocation`, `<returnKey>:journal`, `<verifyKey>:journal`. Jangan mengembed approval code atau secret dalam key.
9. Backdating tidak didukung. `created_at` server timestamp dan `documentDate` hari server; retur masa lalu di luar V1.

## 18. Test matrix wajib lane implementasi

Minimum failing-test-first, menggunakan node test runner/existing HTTP fixtures:

1. Exact math golden tests: fractional qty repeated partial returns, discount repeating scale 6, cumulative full return equals original gross/discount/cost exactly, half-up boundary, zero refund rejection.
2. Remaining qty: partial bertahap, concurrent same original line, reversal mengembalikan qty, duplicate original movement in one request rejected.
3. Legacy conversion: integer, 2dp, scale6 valid; lebih precision rejected; exponent/negative/NaN rejected; sale invariant broken fail-closed.
4. Inventory: sellable creates positive adjust linked; damaged no movement/no COGS reversal; generic inventory reversal guard refuses return refs; reversal negative stock behavior/override audit.
5. Journal: balanced lines exact, dimensions, refund payable account, verification clearing lines, reversal journal inverse and `reversal_of` unique.
6. Drawer: cash refund reduces expected close, reversal increases expected, insufficient drawer cash blocked, no session/device/cashier mismatch blocked, non-cash never affects drawer.
7. Approval: missing permission draft, policy threshold, hard deny no draft, payload drift hash mismatch, wrong code lock, expiry, requester self-decision denied, consume exactly once, approval+post atomic rollback.
8. Permission/remote/location: route coverage registry positive/negative, cashier vs admin, remoteRestricted, cross-location sale return blocked.
9. Idempotency: replay same response without duplicate movement/journal/allocation/claim/audit effect; conflict payload 409; process restart.
10. HTTP taxonomy: validation errors safe, not-found non-enumerating, conflict categories, approval errors existing snake_case.
11. Claim lifecycle: unverified visible, verify once, duplicate verification reference detection input available, cancelled on reversal, verified blocks return reversal.
12. UI/model tests: loading/empty/error/disabled/approval states, no cost leak, exact string formatting tidak lewat JS number.
13. Schema/static guard: no new `REAL` money/quantity columns, immutable triggers fire, claims immutable columns protected, foreign key check, additive migration rehearsal.
14. Fraud input tests: audit events contain deterministic fields needed and no secrets/bytes; denied attempts audited bounded.

## 19. Edge cases explicit

1. Sale split payment dapat diretur dengan satu channel refund pilihan explicit. Proportional multi-channel reversal deferred.
2. Overpayment/change pada sale asal tidak membuat refund melebihi collectible line value; formula line anchored tidak memakai totalPaid.
3. Item/item price berubah setelah sale tidak memengaruhi refund; snapshot original authoritative.
4. Sale inventory-only reversal existing membuat sale ineligible V1. Refund atas kasus itu memerlukan corrective lane, bukan retur stok ganda.
5. Sale dengan duplicate item pada beberapa movement lines tetap aman karena anchor adalah movement id, bukan item id.
6. Bundle/composite item tidak didukung V1 bila tidak ada original sale movement item tunggal yang jelas.
7. Negative stock current tidak memblokir restock positif; tetapi reversal retur dapat blocked bila stok sudah keluar.
8. Non-cash claim verified manual tidak membuktikan bank secara cryptographic; laporan harus menyebut verification method.
9. Return bukan alat membatalkan sale. Original sale tetap posted; net effect dibaca dari sale + return chain.
10. Return tidak boleh dipakai memindahkan stok antar lokasi. Cross-location deferred.

## 20. Owner decision gates exact + rekomendasi conservative

| Gate | Exact decision needed | Rekomendasi conservative / dampak bila belum diputus |
|---|---|---|
| RR-G1 | Setujui scope V1 anchored-only, single refund allocation, purchase return deferred, credit/deposit/potong piutang deferred? | Setujui. Ini satu-satunya scope yang tidak mengarang master/settlement yang belum ada. Tanpa approval, implementation tidak mulai. |
| RR-G2 | Tetapkan money scale IDR 2, quantity scale 6, discount percent scale 6, serta transitional decimal snapshot untuk legacy REAL? | Setujui sesuai rekomendasi exact-money. Koordinasi eksplisit dengan exact-money lane; jangan mengisi v13 tanpa rebase decision. |
| RR-G3 | Setujui akun baru `2300 Utang Refund Pelanggan` dan rule slots `sales_return`/`sales_return_refund_clearing`? | Setujui. Alternatif memakai deposit pelanggan ditolak karena deposit bukan liability refund yang sama dan modul deposit belum ada. |
| RR-G4 | Siapa role/user yang menerima `sales_return.create`, `refund.cash`, `refund.external`, `reverse`, `claim.verify`, dan decide keys? | Cashier: create/read saja atau create+external sesuai kebutuhan; cash/refund reversal/verification hanya owner/admin atau approval-backed. Jangan seed grant diam-diam. |
| RR-G5 | Matrix approval/threshold exact: apakah semua cash refund approval pada pilot, atau threshold amount/qty tertentu? | Pilot paling aman: semua cash refund, reversal, dan verification approval; noncash anchored kecil dapat direct bila owner menetapkan threshold. Tidak ada angka inventing. |
| RR-G6 | Apakah retur tanpa struk pernah diaktifkan, dengan cap nilai/frequency apa, dan bagaimana valuation cost unanchored? | Default tetap disabled. Aktivasi hanya setelah valuation dan fraud policy terpisah; jangan hanya mengubah permission. |
| RR-G7 | Apakah manual verification methods `owner_attestation/bank_mutation_reference/provider_export_reference` cukup untuk V1, dan siapa boleh verify? | Setujui hanya untuk owner/admin berpermission tinggi dengan reference wajib. Photo/attachment saja tidak cukup. Rekonsiliasi otomatis tetap deferred. |
| RR-G8 | Apakah damaged line tanpa inventory/COGS reversal adalah policy finansial yang diinginkan, dan kapan attachment wajib? | Setujui untuk V1 karena no auto-restock/no fabricated asset. Note wajib; photo wajib hanya setelah attachment lane aktif dan threshold owner. |
| RR-G9 | Apakah cross-location return tetap dilarang V1? | Setujui larangan. Cross-location memerlukan transfer/receive dan provenance settlement yang belum ada. |
| RR-G10 | Apakah sale yang sudah inventory-reversed legacy harus tetap ineligible, dan bagaimana refund-only historical correction ditangani? | Tetap ineligible. Historical correction memerlukan owner-approved accounting correction/manual refund spec, bukan retur stok ganda. |
| RR-G11 | Setujui reversal retur hanya whole-document, verified external claim blocks reversal, dan cash reversal diblokir setelah session asal closed? | Setujui. Partial reversal menambah rounding/settlement complexity; verified money-out tidak boleh dibatalkan di atas kertas; closed-session recovery memerlukan correction lane, bukan backdating. |
| RR-G12 | Setujui guard yang melarang generic `postReversal` pada ref retur, walau itu mengubah behavior endpoint inventory reversal existing? | Setujui. Ini menutup celah inventory reversal memisahkan stok dari refund. |
| RR-G13 | Attachment object types/retention/backup bytes: kapan registry diperluas dan apakah external bytes backup menjadi blocker pilot? | Reservasi sekarang, aktivasi upload setelah attachment lane. Jika owner menganggap bukti foto wajib operasional, backup continuity menjadi blocker pilot. |
| RR-G14 | Kapan purchase return lane boleh mulai dispec implementation-ready? | Hanya setelah purchasing/supplier/payable capability map owner-approved. Jangan memakai adjustment stok sebagai retur supplier. |
| RR-G15 | Apakah cash refund dibatasi pada open session dengan `cashier_id = actor_user_id`, atau shared drawer diperbolehkan dengan accountability model apa? | Default conservative: cashier-owned session saja. Shared drawer hanya bila owner menerima accountability lemah atau menambah control handover eksplisit; jangan longgar diam-diam. |

## 21. Conflicts dan tensions yang dibawa forward

1. Threat model menyebut retur tanpa referensi mungkin sebagai exception; spec ini menunda aktivasinya karena valuation/cost dan fraud controls belum cukup. Ini stricter, bukan kelalaian.
2. Ketoko flex mode memperlihatkan behavior yang user mungkin kenal, tetapi flex pricing editable adalah fraud surface. Spec ini tidak meniru implementasi atau menjadikannya default.
3. Exact-money plan belum memutus final scale/version. Spec ini memakai rekomendasi scale 2/6 tetapi tetap RR-G2. Jangan menganggap ini owner ratification.
4. Existing minor-unit semantics campur scale 0/2 di approval/policy. Adapter policy return harus memakai scale 2 consistently atau menunggu exact-money decision; jangan memperkenalkan ambiguity ketiga.
5. Stock operational masih REAL sampai exact migration. Return lines exact-native, tetapi stock view legacy belum dapat diklaim exact end-to-end. Implementation report harus menyebut ini apa adanya.
6. `postReversal` existing dapat memisahkan inventory dan money pada sale/ref. Spec menambah guard untuk retur refs tetapi tidak diam-diam mengubah semantic sale reversal existing; tension itu tetap keputusan owner/accounting lane.
7. Attachment evidence tidak sama dengan settlement verification. Manual verification V1 adalah controlled attestation, bukan rekonsiliasi bank penuh.
8. Backup SQLite tidak mencakup attachment bytes; bila owner menjadikan foto wajib, pilot readiness terkait backup lane.
9. Customer/deposit/piutang prerequisite belum ada. Walaupun Ketoko punya Deposit/Pot Piutang, fitur itu tidak dapat dibangun production-grade di current-main tanpa fabricasi.
10. Accounting sale payload tidak persisted; audit/investigasi harus memakai snapshot retur + journal hash. Bila owner ingin payload journal replay penuh, itu perlu spec accounting evidence terpisah.

## 22. Documentation/implementation handoff

Lane ini hanya documentation. Verifikasi lane ini: review consistency dan `git diff --check`; tidak ada `npm run verify` yang diklaim karena tidak ada perubahan kode.

Implementation lane berikutnya wajib: owner gates dulu, TDD red-green-refactor, permission registry/route coverage, migration additive reversible-forward-only, UI states lengkap, fraud/audit inputs, dan `npm run verify`. Sebelum merge UI, anti-slop/frontend review mengikuti AGENTS.md. Parity row capability ini berada di `spec`, belum `built` atau `verified-in-store`.
