# Audit lintas-domain: kolom legacy yang retired di EM10

Tanggal: 2026-12
Lane: `audit-em10-legacy-columns-wide`
Sifat: audit read-only terhadap kode produksi; tidak ada fix produksi di lane ini.

## Ringkasan eksekutif

Kelas bug yang sama dengan dua path inventory yang sudah diketahui **tidak terbatas pada inventory-movement**. Audit menemukan enam cluster produksi non-inventory yang patah di database EM10 retired-state:

1. **Accounting inventory valuation reconciliation** masih membaca `movements.qty` dan `movements.unit_cost` — probe gagal: `Error: no such column: qty`.
2. **Accounting drawer variance** masih membaca `cash_sessions.expected_cash`, `counted_cash`, dan `difference` — probe gagal: `Error: no such column: cs.expected_cash`; path snapshot/decision gagal: `Error: drawer variance must be finite`.
3. **Piutang reminder outbox writer/retry** masih menulis/update kolom `receivable_reminder_outbox_items.amount` — probe gagal: `Error: table receivable_reminder_outbox_items has no column named amount` dan `Error: no such column: amount`.
4. **Attachment payment-evidence reports** masih membaca `payment_allocations.amount` — probe gagal: `Error: no such column: pa.amount`.
5. **Fraud scanner** masih menganggap legacy cash/movement fields ada setelah `SELECT *` — probe gagal: `Error: fraud scan failed | cause1: cash session difference must be finite decimal money exactly representable at scale 2 | cause2: numeric value must be finite`.
6. **Dashboard/transfer read model** masih membaca `movements.qty` — probe gagal: `Error: no such column: qty`.

Temuan positif: kartu stok exact path, stock summary, core piutang open-items/read model, laporan accounting utama berbasis journal, dan backup lane-schema classifier berjalan di sandbox EM10. CSV export yang murni memformat read model exact tidak sendiri menyentuh kolom legacy.

## Metode

1. Membaca migrasi `src/db/exact-money-conversion.ts`, `exact-money-em6-migration.ts`, `exact-money-em7-migration.ts`, `exact-money-em9-cutover.ts`, dan terutama `exact-money-em10-retirement.ts`.
2. Memindai seluruh `src/` untuk referensi SQL ke kolom/view legacy. Hit di migration scripts diperlakukan sebagai bukti schema/evidence, bukan runtime suspect. Hit TypeScript/API yang kebetulan bernama `qty`, `amount`, atau `total` tetapi bukan SQL tidak dimasukkan sebagai suspect.
3. Membuat database sandbox in-memory berstatus **EM10 retired** lewat fixture repo:
   - `buildExactMoneyPreMigrationFixture(db)`;
   - migrasi EM6–EM8 lewat `migrateThroughEm8`;
   - aktivasi EM9 lewat `activateEm9`;
   - retirement EM10 lewat `retireEm10`.
   Hasil sandbox: `PRAGMA user_version = 905`, retirement report `pass`, kolom `movements` final hanya `qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled` dan kolom non-numeric lainnya.
4. Menjalankan probe executable langsung terhadap function/path produksi berbahaya, lalu mencatat error exact. Probe hanya membaca/menulis sandbox in-memory; tidak menyentuh database produksi.
5. Klasifikasi:
   - **CONFIRMED-BROKEN**: probe executable gagal di EM10 retired-state.
   - **SUSPECT**: referensi legacy berbahaya ditemukan tetapi belum berhasil diisolasi dengan probe independen.
   - **CLEAN**: probe pass, tidak ada referensi legacy pada path EM10, atau referensi legacy memang sengaja berada di luar database EM10 (misalnya scratch restore backup legacy).

## Inventaris kolom/object yang retired atau berubah semantic di EM10

Sumber utama: `src/db/exact-money-em10-retirement.ts` (`RETIRED_OBJECTS`, rebuild DDL) dan `src/db/exact-money-conversion.ts`.

| Object legacy | Representasi lama | Representasi/semantics EM10 | Status EM10 |
|---|---|---|---|
| `items.price` | `INTEGER` rupiah scale-0 | `items.price_minor INTEGER` minor scale-2 | retired |
| `movements.qty` | `REAL` kuantitas major/base, sign menentukan arah | `movements.qty_scaled INTEGER` scale 10^-6 | retired |
| `movements.unit_cost` | `REAL` rupiah major | `movements.unit_cost_minor INTEGER` scale-2 | retired |
| `movements.unit_price` | `REAL` rupiah major | `movements.unit_price_minor INTEGER` scale-2 | retired |
| `movements.discount_percent` | `REAL` persen | `movements.discount_percent_scaled INTEGER` scale 10^-6 persen | retired |
| `sale_documents.total` | `REAL` rupiah major | `sale_documents.total_minor INTEGER` scale-2 | retired |
| `sale_documents.total_paid` | `REAL` rupiah major | diganti semantic split `total_tendered_minor + total_financed_minor`; `total_paid_minor` hanya staging/evidence migrasi, bukan kolom final | retired + semantic change |
| `sale_documents.change_amount` | `REAL` rupiah major | `sale_documents.change_minor INTEGER` scale-2 | retired |
| `payment_allocations.amount` | `REAL` rupiah major | `payment_allocations.amount_minor INTEGER` scale-2 | retired |
| `cash_sessions.opening_float` | `REAL` rupiah major | `opening_float_minor INTEGER` scale-2 | retired |
| `cash_sessions.expected_cash` | `REAL` rupiah major | `expected_cash_minor INTEGER` scale-2 | retired |
| `cash_sessions.counted_cash` | `REAL` rupiah major | `counted_cash_minor INTEGER` scale-2 | retired |
| `cash_sessions.difference` | `REAL` rupiah major | `difference_minor INTEGER` scale-2 | retired |
| `receivable_reminder_outbox_items.amount` | `REAL` rupiah major | `amount_minor INTEGER` scale-2 | retired |
| `movement_stock` | compatibility view atas `movements.qty` | `movement_stock_exact` atas `qty_scaled`; view lama di-drop | retired |
| `receivable_reminder_open_items.original_amount` | nama projection legacy | `original_amount_minor` | retired/renamed |
| `receivable_reminder_open_items.outstanding_amount` | nama projection legacy | `outstanding_amount_minor` | retired/renamed |
| `exact_money_em6_*_staging` | staging migrasi EM6 | tidak ada | retired |

Catatan penting agar fix lane tidak overcorrect: `stock_balance_projection.qty` masih REAL secara sengaja sebagai controlled projection dan ada di daftar pengecualian EM10 strict guard; ia **bukan** kolom retired. Demikian pula `total_paid_minor`/`change_amount_minor` adalah staging/evidence konversi EM6/EM7, bukan kolom final EM10.


## Ringkasan adjudikasi scan lexical per area

Tabel ini adalah peta file-level dari grep lintas `src/`; detail probe dan error exact ada di tabel findings berikutnya.

| Area/file | Adjudikasi | Alasan singkat |
|---|---|---|
| `src/accounting/read-models.ts` inventory reconciliation helpers | **CONFIRMED-BROKEN** | Query reconciliation tidak bercabang retired dan membaca `qty`/`unit_cost`; lihat finding 1. |
| `src/accounting/drawer-reconciliation.ts` | **CONFIRMED-BROKEN** | Exception query memakai kolom legacy eksplisit; snapshot memakai `SELECT *` lalu field legacy; lihat findings 2-3. |
| `src/accounting/sale-posting.ts` dan report journal-native | **CLEAN untuk legacy-column class** | Sale posting memilih `unit_cost_minor` saat retired; report utama journal-native tidak membaca operational legacy numeric columns. |
| `src/receivable-reminders/store.ts` | **CONFIRMED-BROKEN di writer/retry; CLEAN di read side** | Read open-items exact-aware, tetapi insert/update outbox masih menulis `amount`; lihat findings 4-5. |
| `src/receivables/*` open-items/read-models | **CLEAN** | Probe open-items pass dan query memakai exact minor projections. |
| `src/attachments/reporting.ts` | **CONFIRMED-BROKEN** | Shared payment-allocation projection/filter masih memakai `pa.amount`; lihat finding 6. |
| `src/fraud/scanner.ts` | **CONFIRMED-BROKEN** | Fact extraction `SELECT *` diikuti akses field legacy; lihat finding 7 dan suspect AF03/AF06. |
| `src/fraud/evidence-writer.ts`, fraud read models | **CLEAN untuk legacy-column class** | Evidence writer bercabang retired/exact; non-cash report memakai evidence exact. |
| `src/transfers.ts` dan consumer dashboard di `src/server/http.ts` | **CONFIRMED-BROKEN** | `listTransfers` masih select/filter `qty`; lihat finding 8. |
| `src/read-models.ts` kartu stok/items stock | **CLEAN** | Legacy SQL masih ada hanya pada branch non-retired; exact branch memakai `qty_scaled`/`*_minor` dan probe pass. |
| `src/payments.ts` | **CLEAN untuk legacy-column dimension** | Query payment/drawer bercabang retired dan memakai evidence exact; ada gap evidence insidental yang dicatat terpisah. |
| `src/posting.ts`, `src/opname/*`, `src/sales-returns/service.ts`, `src/sales-returns/reversal.ts` | **BOUNDARY inventory-owned; berbahaya** | Banyak referensi movement legacy berada di writer/reader inventory-movement. Return read model sudah confirmed dari brief/probe boundary; service/reversal/opname dan beberapa path adjust tetap suspect milik lane inventory. |
| `src/server/report-csv.ts` | **CLEAN** | CSV builder murni memformat output read model; tidak ada SQL langsung ke kolom legacy. Risk-nya mengikuti read model sumber. |
| `src/server/http.ts` response projection | **CLEAN untuk legacy-column class** | Compatibility field `price` pada wire response diproyeksikan dari exact state/read model; tidak ditemukan SQL runtime `items.price` di endpoint EM10. |
| `src/db/backup-lane-schema.ts` | **CLEAN** | Referensi legacy adalah validator/deteksi schema, termasuk penolakan compatibility artifacts setelah retirement. |
| `src/backup/legacy-forward-restore.ts` | **CLEAN-CONTEXTUAL** | Legacy columns dibaca dari scratch database backup pre-EM10 untuk invariant forward-restore, bukan dari live EM10 retired database. |
| `src/db/exact-money-*.ts` | **EXPECTED/EXCLUDED** | Migration scripts memang harus mengetahui legacy schema untuk cleansing, evidence, verification, dan retirement; tidak dihitung sebagai runtime suspect. |

## Tabel findings utama

| # | Domain/path | Referensi legacy | Status | Bukti probe EM10 exact | Dampak dan catatan fix |
|---:|---|---|---|---|---|
| 1 | **Accounting read model — inventory valuation reconciliation**: `src/accounting/read-models.ts` `inventoryValuationReconciliation`; helper `companyMovingAverageCostMinor` line 927, `stockQuantities` lines 944-946, `movementInventoryEvidence` lines 959-962; route `/api/accounting/reconciliation/inventory` | unqualified `movements.qty`, `movements.unit_cost` | **CONFIRMED-BROKEN** | `inventoryValuationReconciliation(db, owner, {})` → `Error: no such column: qty` | Report rekonsiliasi inventory tidak dapat dibuka sama sekali di EM10. Harus pindah ke `qty_scaled` dan `unit_cost_minor` dengan arithmetic exact, bukan sekadar rename bila semantic sign/scale berubah. |
| 2 | **Accounting drawer exceptions read model**: `src/accounting/drawer-reconciliation.ts` `listDrawerVarianceExceptions` lines 511-525 | `cs.expected_cash`, `cs.counted_cash`, `cs.difference` | **CONFIRMED-BROKEN** | `listDrawerVarianceExceptions(db, owner, { locationId: 1 })` → `Error: no such column: cs.expected_cash` | Drawer exception queue accounting gagal di query pertama. Harus membaca `expected_cash_minor`, `counted_cash_minor`, `difference_minor` sebagai integer exact. |
| 3 | **Accounting drawer variance decision/snapshot**: `readDrawerVarianceSnapshot` lines 314-319; caller `decideDrawerVariance` lines 552-554 | `SELECT *` lalu menganggap `row.difference` ada | **CONFIRMED-BROKEN** | `readDrawerVarianceSnapshot(db, 901)` → `Error: drawer variance must be finite` | Ini bukan SQLite `no such column` karena query memakai `SELECT *`; kolom hilang menjadi `undefined`, lalu konversi legacy gagal. Decision drawer variance tidak bisa berjalan benar di EM10. |
| 4 | **Piutang reminders — create delivery/outbox**: `src/receivable-reminders/store.ts` `insertOutboxItem` lines 132-143, dipanggil oleh `createDeliveryWithOutbox` line 268 | insert column `amount` bahkan ketika branch `amount_minor` terdeteksi | **CONFIRMED-BROKEN** | `createDeliveryWithOutbox(...)` → `Error: table receivable_reminder_outbox_items has no column named amount` | Daily/telegram/in-app reminder delivery creation gagal saat menulis outbox di EM10. Branch exact harus berhenti menulis kolom legacy. |
| 5 | **Piutang reminders — retry outbox**: `prepareReminderDeliveryRetry` lines 294-356, terutama update line 321 dan insert line 341 | `UPDATE ... SET amount = ?`; insert column `amount` | **CONFIRMED-BROKEN** | setelah delivery fixture dipaksa `pending`: `prepareReminderDeliveryRetry(...matching...)` → `Error: no such column: amount`; `prepareReminderDeliveryRetry(...new item...)` → `Error: no such column: amount` | Retry reminder tidak EM10-safe. Probe new-item juga gagal; error exact yang tertangkap sama, jadi fix lane harus menguji kedua branch update dan insert secara terpisah. |
| 6 | **Attachment/payment-evidence reports**: `src/attachments/reporting.ts` `missingPaymentEvidence` lines 124-153, shared `evidenceSelect` projection around line 193, `linkTarget` around line 323; exported consumers include `unreviewedEvidence`, `duplicateBlobUsage`, `paymentEvidenceReport` | `pa.amount`, predicate `pa.amount > 0` | **CONFIRMED-BROKEN** | `missingPaymentEvidence(db, { locationIds: [1] })` → `Error: no such column: pa.amount` | Semua report yang memakai shared select/projection ini harus diaudit saat fix; satu probe pada `missingPaymentEvidence` cukup membuktikan cluster karena query SQL legacy identik dipakai ulang. |
| 7 | **Fraud scanner**: `src/fraud/scanner.ts` `readFacts` lines 62-75 uses `SELECT *`; AF01 lines 94-98; downstream AF03 lines 356-359 and AF06 lines 478, 511-514 | `session.difference`, `session.expected_cash`, `row.qty`, `row.unit_cost`, `original.qty`, `session.counted_cash` | **CONFIRMED-BROKEN** untuk scan end-to-end | `runFraudScan(...)` → `Error: fraud scan failed \| cause1: cash session difference must be finite decimal money exactly representable at scale 2 \| cause2: numeric value must be finite` | Scanner produksi gagal dan menandai run failed. Kegagalan pertama ada di AF01 cash variance. Downstream rule AF03/AF06 masih **SUSPECT** secara independen karena tidak sempat terekseskusi setelah AF01; secara lexical mereka juga membaca field legacy dan berpotensi false-positive karena `Number(undefined)` menjadi `NaN`. |
| 8 | **Dashboard/transfer read model**: `src/transfers.ts` `listTransfers` lines 36-52; digunakan oleh operational bootstrap/scoped transfers di `src/server/http.ts` line 1268 dan create-transfer response line 2447 | select/filter `qty` pada `movements` | **CONFIRMED-BROKEN** | `listTransfers(db)` → `Error: no such column: qty` | Bootstrap/dashboard yang menyertakan transfer dan response create-transfer dapat gagal. Ada overlap ownership dengan inventory-movement; dicatat di sini karena permukaan dashboard diminta eksplisit. |
| 9 | **Boundary inventory/sales-return yang sudah diketahui**: `src/sales-returns/returnable.ts` `getReturnableSale` lines 44-61 | `pa.amount`, `sale.total_paid`, `sale.total`, `sale.change_amount` | **CONFIRMED-BROKEN — out-of-scope untuk lane fix wide** | `getReturnableSale(db, { referenceSaleRef: 'em0-sale-1' }, owner)` → `Error: no such column: pa.amount` | Ini mengonfirmasi ulang bug yang sudah disebut di brief dan dimiliki lane `fix-em10-inventory-paths`. Jangan dibiarkan hilang dari dependency graph karena sales-return masih menjadi input fraud/refund/dashboard operational. |

## Suspects yang belum terbukti independen

| Domain/path | Referensi | Status | Alasan |
|---|---|---|---|
| `src/fraud/scanner.ts` AF03 adjustment valuation lines 356-359 | `row.qty`, `row.unit_cost` | **SUSPECT** | Scanner end-to-end sudah confirmed broken di AF01, sehingga probe tidak mencapai evaluasi ini. Perlu probe rule-level atau fixture dengan AF01 dimatikan. |
| `src/fraud/scanner.ts` AF06 reversal/closure consistency lines 478, 511-514 | `original.qty`, `row.qty`, `session.expected_cash`, `session.counted_cash`, `session.difference` | **SUSPECT** | Sama: tidak terekseskusi setelah kegagalan AF01. Lexically berbahaya; `Number(undefined)` dapat menghasilkan `NaN` dan false-positive/negative, bukan hanya exception. |
| `src/sales-returns/service.ts` lines 79, 103; `src/sales-returns/reversal.ts` lines 31, 119 | `unit_cost`, `qty`, insert legacy movement columns | **SUSPECT — inventory-owned boundary** | Termasuk keluarga return/inventory-write yang secara eksplisit dimiliki lane inventory. Tidak diproble di lane ini agar tidak menduplikasi ownership. |
| `src/opname/*` writer/read paths | legacy movement columns sesuai brief awal | **SUSPECT — inventory-owned boundary** | Brief sudah menyatakan opname writer terbukti broken; audit ini tidak mengulang ownership inventory. |

## CLEAN atau tidak broken untuk kelas-bug legacy-column EM10

| Domain/path | Status | Bukti/catatan |
|---|---|---|
| **Kartu stok**: `src/read-models.ts` `getItemMovements`, `getStockCard` | **CLEAN** | Probe EM10: `getStockCard(db, 1, 1)` pass. Exact branch memakai `qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled`. |
| **Stock summary/dashboard items**: `getItems`, `getStockSummary` | **CLEAN** | Probe pass: `getItems` dan `getStockSummary` dieksekusi tanpa error. `stock_balance_projection.qty` memang masih REAL tetapi bukan kolom retired; jangan diganti dalam lane ini tanpa keputusan terpisah. |
| **CSV kartu stok**: `src/server/report-csv.ts` `stockCardCsvRows` | **CLEAN** | Pure formatter tanpa SQL; inputnya berasal dari `getStockCard` exact-aware yang pass. |
| **Accounting journal-based reports**: `trialBalance`, `cashBankPosition`, `incomeStatement`, `balanceSheet`, `cashFlowReport` | **CLEAN untuk legacy-column class** | Probe no-error di EM10 untuk kelima report tersebut. Probe ini tidak memvalidasi correctness angka bisnis, hanya ketiadaan kegagalan legacy-column. |
| **CSV accounting reports**: `trialBalanceCsvRows`, `incomeStatementCsvRows` | **CLEAN** | Pure formatter exact-minor; tidak ada SQL. |
| **Piutang core open items**: `src/receivables/read-models.ts` `listOpenReceivableItems` | **CLEAN** | Probe pass tanpa error. Query memakai `original_amount_minor`, `initial_outstanding_minor`, `outstanding_minor` dan projection exact. |
| **Piutang reminder read side**: `readOpenItems`, `revalidatePendingOutbox` | **CLEAN** | Probe `readOpenItems(...openOnly...)` pass tanpa error. View `receivable_reminder_open_items` di EM10 menyediakan `original_amount_minor` dan `outstanding_amount_minor`. Writer/retry tetap broken seperti finding 4-5. |
| **CSV piutang aging**: `receivableAgingCsvRows` | **CLEAN** | Pure formatter exact-minor; sumber read model exact pass. |
| **Backup lane schema classification**: `src/db/backup-lane-schema.ts` `classifyBackupLaneSchema` | **CLEAN** | Probe pass: `{"kind":"exact_money_lane_verified","schemaVersion":905,"laneState":"em10_retired"}`. Validator secara eksplisit menolak legacy columns dan mewajibkan exact-only shape. |
| **Legacy forward restore invariants**: `src/backup/legacy-forward-restore.ts` lines 70-73, 153-157 | **CLEAN-CONTEXTUAL, bukan runtime EM10 broken** | Referensi `price`, `qty`, `opening_float`, `total_paid`, dll adalah format invariant untuk database scratch **pre-EM10 legacy** yang sedang di-forward-restore, bukan query ke live EM10 retired database. Tidak boleh “difix” dengan exact columns tanpa membedakan source schema. Tidak ada probe full protected-restore di lane ini karena butuh artifact/key custody lengkap. |
| **Payment/posting core sale dan drawer expected-cash query shape** | **CLEAN untuk legacy-column dimension** | `src/payments.ts` punya branch `isExactMoneyEm10RetirementComplete` yang memakai exact columns; repo juga sudah memiliki `tests/exact-money-em10-runtime.test.ts` untuk post-purchase/sale/drawer exact-only. Lihat catatan insidental di bawah untuk failure evidence-availability yang berbeda. |
| **Fraud evidence writer** | **CLEAN** | `captureSaleLineEvidence` secara eksplisit bercabang retired/exact/legacy dan memakai `price_minor`/`unit_cost_minor` pada EM10. |
| **Fraud read models / non-cash claim report SQL** | **CLEAN static untuk legacy-column class** | Query memakai `fraud_sale_payment_evidence.amount_minor` dan hanya kolom non-retired `sale_documents.location_id/created_at`. Probe end-to-end terhenti pada authorization setup probe (`fraud permission denied`), bukan pada SQL legacy; tidak ada indikasi legacy-column breakage. Scanner tetap broken. |
| **`movement_stock` compatibility view di runtime produksi** | **CLEAN** | Selain migration/backup schema validation, tidak ditemukan runtime read produksi yang masih memakai `movement_stock`; read stock memakai `stock_balance_projection` atau exact movement rows. |

## Temuan insidental di luar kelas-bug legacy-column

Probe `expectedDrawerCashComponentsMinor(db, 902)` di sandbox gagal dengan:

```text
Error: sale cash payment exact evidence unavailable
```

Ini **bukan** bukti penggunaan kolom retired: branch EM10 sudah memakai `fraud_sale_payment_evidence.amount_minor`/`change_minor`. Error menunjukkan gap evidence exact untuk payment allocation fixture/cash sale tertentu. Ini mungkin berarti data migration tidak melengkapi evidence atau runtime terlalu strict terhadap row lama.

Observasi statis tambahan: helper `legacyOutboxRealAmount` di `src/receivable-reminders/store.ts` mengembalikan integer minor langsung sebagai `Number`, sedangkan spesifikasi konversi EM6 memperlakukan legacy `receivable_reminder_outbox_items.amount REAL` sebagai decimal major-unit. Ini adalah discrepancy semantic yang terlihat bahkan sebelum column retirement; lane fix tidak boleh menganggap helper itu sumber kebenaran untuk display atau backfill.

Kedua temuan di atas berada di luar mandat “legacy retired columns”, tetapi harus diteruskan sebagai input triage EM10 terpisah agar tidak tertukar dengan fix rename kolom.

## Prioritas fix lane berikutnya

1. **P0 — accounting correctness**: perbaiki `inventoryValuationReconciliation` dan drawer variance list/decision. Keduanya adalah read/decision path finansial yang langsung 500/throw di EM10.
2. **P0 — fraud safety**: rework `runFraudScan` fact model ke exact columns; jangan hanya rename karena `SELECT *` menyembunyikan missing fields menjadi `undefined` dan dapat menciptakan false-positive/negative.
3. **P1 — piutang reminder delivery**: pisahkan insert/update outbox exact-only dari compatibility pre-EM10, dengan regression test untuk create, retry-existing, dan retry-new-item.
4. **P1 — attachment evidence reports**: ganti semua shared projection/filter `pa.amount` ke `amount_minor` exact dan tentukan apakah `legacy_amount_display` masih boleh ada pada mode retired (sebaiknya tidak).
5. **P1 — dashboard transfer list**: koordinasikan dengan lane inventory karena ini inventory-adjacent, tetapi user-facing impact-nya adalah dashboard/bootstrap.
6. **P2 — boundary inventory/return/opname**: biarkan owner lane `fix-em10-inventory-paths`; gunakan tabel boundary di atas supaya tidak ada path return/opname yang diasumsikan sudah tercover oleh fix non-inventory.

## Batasan audit

- Probe memakai fixture migrasi repo, bukan database produksi nyata. Ini sengaja karena lane read-only dan destructive retirement tidak boleh dijalankan di data nyata.
- Scan lexical tidak membuktikan semua reachability; karena itu status dipisah antara `CONFIRMED-BROKEN`, `SUSPECT`, dan `CLEAN`.
- `CLEAN` berarti clean untuk kelas-bug kolom legacy EM10, bukan jaminan correctness bisnis/end-to-end penuh.
- Tidak ada kode produksi yang diubah. Satu-satunya deliverable lane ini adalah dokumen audit ini.
