# Audit independen cross-cutoff domain closure — 2026-12

Lane: `plan-cross-cutoff-domain-closure-r2`
Base terverifikasi: `c533034fd5af70630ea547f0a8aa3ba9edc59905` (`merge: x/plan-copy-forward-engine`)
Anchor terverifikasi: `docs/ops/em6-streaming-redesign-2026-12.md`
Sifat: **design/docs only, audit independen read-only**. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Owner belum membuka freeze implementation.

## 0. Verdict eksekutif

**14 hari kalender cukup hanya sebagai seed volume untuk rows yang memang closed/selesai. 14 hari tidak cukup sebagai domain-closure boundary.** Correctness migrasi harus ditutup oleh state, lineage, dan economic equation, bukan oleh tanggal. Ini konsisten dengan rekomendasi sizing di `docs/ops/cutoff-window-analysis-2026-12.md`, tetapi audit ini menemukan beberapa gap closure yang belum cukup eksplisit di WS-03b/c/d/e.

Temuan paling penting:

1. **Anchored sales-return adalah blocker closure terbesar.** `getReturnableSale` tidak mempunyai batas umur. Eligibility membaca `sale_documents`, semua `movements` sale, `payment_allocations`, sale journal, existing return lines, dan reversal movements (`src/sales-returns/returnable.ts`). Karena itu *setiap* sale lama yang masih punya qty tersisa berpotensi menjadi target return, termasuk sale bertahun-tahun sebelum `T0`. Menyalin hanya 14 hari membuat return lama gagal/terbaca ineligible. WS-03e adalah reporting bridge, bukan operational resolver untuk mutation return.
2. **Cash session adalah atomic economic closure group.** `expectedDrawerCashMinor` menghitung opening float + seluruh cash sale tender − change + counter receivable payment − reversal − refund + return reversal (`src/payments.ts:1236-1249`; equation detail juga di `src/db/exact-money-em7-migration.ts`). Menyalin satu cash session tanpa seluruh rows yang menyebut session itu menghasilkan rekonsiliasi palsu.
3. **Active opname yang straddling cutoff tidak dapat dilanjutkan hanya dengan baseline `T0`.** Book quantity opname dihitung dengan scan seluruh `movements` sampai `movement_highwater_id` sesi (`src/opname/stock.ts`). Bila sesi dibuat sebelum `T0` dengan highwater `H0<T0`, baseline pada `T0` tidak merekonstruksi state pada `H0`; perlu baseline khusus sesi, delta movement `[H0,T0]`, atau owner-forced close/cancel/quarantine.
4. **Receivable open/partial menarik seluruh allocation/cancellation lineage tanpa batas umur.** Projection dan trigger memakai equation `initial_outstanding − net payment allocations − cancellation` (`src/db/receivables-outstanding-projection-migration.ts`). Menyalin invoice lama tanpa payment/reversal/cancellation historis akan meng-overstate outstanding.
5. **Clearing aging tidak boleh netted.** Umur dihitung dari unresolved debit lots per `(location, channel, bank)`, dengan credit excess juga diproses (`src/accounting/read-models.ts`). Cutoff harus membawa unresolved lots/dimensi atau baseline lots signed, bukan saldo net. Settlement evidence tidak menunjuk sale/payment asal secara eksplisit, jadi closure per-invoice tidak tersedia dari schema.
6. **Accounting baseline di WS-03b/c terlalu sempit bila hanya "akun/dimensi lokasi".** Journal lines membawa counterparty, location, origin location, item, payment channel, bank, cash session, source line, transfer reference, dan tax dimensions (`src/db/accounting-migration.ts`). Reconciliation operational-vs-journal untuk cash, receivable, inventory, dan clearing bergantung pada grain itu.
7. **Fraud/audit/attachment closure bersifat polymorphic dan recursive.** `fraud_finding_sources`, `audit_events.object_type/object_id`, dan `attachment_links.object_type/object_id` bukan FK schema biasa. Fixpoint closure harus memakai object registry eksplisit; closure berdasarkan FK saja akan kehilangan evidence.
8. **Backdating adalah skenario nyata, bukan teoritis.** Receivable payment menerima `receivedAt` backdated dengan policy/approval (`src/receivables/receivable-service.ts`), dan journal operational backdating hanya diizinkan melalui narrow validated receivable evidence (`src/accounting/journal-service.ts:85-105`). Partition harus memisahkan *business effect time* dan *ingestion highwater*.

Kesimpulan desain: pertahankan **14 hari sebagai hot activity seed**, tetapi jangan menyebutnya cukup sampai seluruh closure groups pada matrix di bawah executable, terukur dari production, dan amendemen WS-03b/c/d/e ditutup.

## 1. Definisi closure yang dipakai audit ini

- `T0`: business-effect cutoff timestamp UTC inclusive-exact. Row tepat `T0` mengikuti aturan anchor: exact/copy-forward, bukan archive-only/baseline effect.
- `H`: final ingestion highwater/membership boundary pada frozen snapshot `S`.
- **Hot exact copy**: rows dengan canonical business/effect time `>=T0` atau rows pasca-`T0` yang memang activity baru.
- **Baseline effect**: rows/facts `<T0` yang economic effect-nya sudah terwakili dalam opening baseline pada `T0`. Rows boleh physically copied untuk lineage/audit, tetapi tidak boleh dihitung lagi sebagai activity.
- **Reference copy**: rows `<T0` yang dibutuhkan sebagai parent/FK/evidence/live-state anchor tetapi tidak mempengaruhi opening equation secara langsung.
- **Archive-only**: rows closed/terminal yang tidak dibutuhkan operational state, mutation lineage, atau audit live; tetap authoritative di sealed archive/projection.

Catatan penting: baseline bukan row transaksi tiruan. Bila full fact lineage memang di-copy dan projection dapat dibangun ulang dari facts itu, baseline tetap berfungsi sebagai **proof/conservation artifact**, bukan sumber double-count.

## 2. Matrix dependency/closure exact

Legenda penilaian 14 hari:

- **Ya*** = cukup untuk aktivitas normal hanya bila closure state/lineage lengkap.
- **Tidak** = tanggal saja terbukti tidak menutup domain.
- **Kondisional** = umumnya cukup operasional, tetapi tail/exception tidak dibatasi umur.

| Entity/domain | Mengapa harus ikut cutoff closure | Selector SQL konseptual | 14 hari cukup? | Baseline vs hot copy vs archive-only | Edge cases lintas boundary | Amendment WS |
|---|---|---|---|---|---|---|
| `sale_documents` | Sale anchor untuk movement sale, payment split, receivable sale, returnable lookup, journal `source_type='sale'`, fraud evidence, attachments, cash session, audit. Returnable lookup tanpa batas umur. | Seed hot: `WHERE created_at >= :T0 AND created_at < :H`. Closure: `sale_ref` dari selected receivable/return/refund/payment/journal/fraud/attachment/audit. Potential-returnable ideal: sale dengan remaining qty >0, tidak financed, tidak reversed, journal valid (lihat §3.1). | **Tidak** untuk operational returns. Ya* untuk aktivitas kasir baru. | Hot: sales `>=T0`. Baseline effect: sales `<T0` dalam inventory/accounting baseline. Reference: sales `<T0` ditarik open receivable/return/evidence. Archive-only: closed sales tidak returnable dan tidak live-linked. | Sale exact-`T0`, financing sales, journal reversed/corrected, qty return belum exhausted, integer ref/id tidak boleh reuse. | **WS-03d** reverse closure lengkap. **WS-03e/WS baru** operational returnable resolver atau owner policy/evidence capsule; reporting federation tidak cukup. |
| `payment_allocations` + `payment_channels` + `banks` | Allocation menentukan cash/card/provider split, tendered/financed totals, drawer cash, refund original payment, fraud payment evidence, attachment target. Immutable. | `SELECT pa.* FROM payment_allocations pa WHERE pa.sale_ref IN selected_sales`; plus `pa.id` dari `refund_allocations.original_payment_allocation_id`, fraud evidence, attachment links, cash-session closure. Payment document tidak boleh partial per sale. | **Tidak** bila sale lama dapat diretur/direferensikan. Ya* untuk hot sales. | Hot: allocation hot sales. Baseline effect: allocation lama dalam sale/cash/clearing baseline. Reference: original payment allocation untuk return/evidence. Archive-only: allocation closed sale tidak live-linked. | Split payment mixed custody; channel config versi berubah; `creates_receivable`; original payment allocation optional pada refund. | **WS-03d**: closure per sale + refund + cash session. **WS-03b/c**: custody/channel version snapshot ikut baseline/evidence hash. |
| `movements` inventory lineage | Ledger immutable untuk sale/purchase/transfer/adjust/reversal/bundle; menentukan stock, moving-average cost, opname book qty, return anchoring, fraud evidence, adjustment lineage. | Seed hot: `created_at >= :T0 AND created_at < :H`. Closure: `ref_id` selected sale/return/adjust/opname docs; `reversal_of` ancestry recursive; `original_movement_id`/`inventory_movement_id` return lines; `movement_id` opname interim/adjustments; fraud `movement_id`; highwater constraints. | **Ya*** hanya karena inventory baseline. **Tidak** untuk active opname straddler tanpa baseline khusus; tidak untuk returnable all-history bila resolver tidak ada. | Baseline: semua effect `<T0` per `(item,location)` termasuk qty/costed qty/cost sum/highwater/digest/depleted state. Hot: movements `>=T0`. Reference: old movement anchors untuk return/opname/fraud. Archive-only: closed movement detail terwakili baseline, tidak live-linked. | Transfer satu row lintas lokasi; reversal chain; legacy `bundle_out`; movement id monotonic/highwater; backfilled/out-of-order; qty sign semantics; costed/uncosted rows. | **WS-03b/c**: baseline simpan qty+costed qty+cost sum+highwater+depleted state per item/location. **WS-03d**: reversal ancestry fixpoint. **WS-03e**: stock card/valuation federation exactly-once. |
| `stock_balance_projection` | Runtime stock summary transactional, tetapi derived, dapat rebuild. Jangan copy sebagai authority. | Rebuild dari signed opening baseline `T0` + copied exact movements `>=T0`; compare semantic oracle vs source projection. | **Ya*** setelah baseline benar. | Derived rebuild. Tidak hot copy, tidak archive authority. | Baseline highwater salah → double-count/gap; transfer/sign semantics; cost tidak ada di projection qty-only. | **WS-03d**: rebuild sudah direncanakan; perlu test active-opname highwater edge dan deterministic output. |
| `sales_return_documents` + `sales_return_lines` | Return membalik revenue/inventory, bergantung original sale/movement/payment/journal. Lines memvalidasi anchor movement ke sale (`src/db/refund-return-migration.ts`). | Seed hot: `d.created_at >= :T0`. State closure: returns dengan unverified claim atau reversal lineage live. Reverse closure: `reference_sale_ref`, `original_movement_id`, `inventory_movement_id`, journal, approval, cash session, original payment allocation. Semua lines untuk selected return. | **Tidak** untuk lookup sale lama; **Ya*** untuk returns dibuat pasca-cutoff bila resolver tersedia. | Hot: returns `>=T0`. Reference/baseline: returns lama yang mengurangi remaining qty/masih evidence. Archive-only: terminal old returns tidak live-linked. | Return partial bertahap; reversal return; damaged vs sellable; unanchored legacy shape; original movement archive-only; sale journal/tax/financed unsupported. | **WS-03d**: return document atomic per doc/line/refund/reversal. **WS-03e/WS baru**: operational anchor resolution lintas archive. |
| `refund_allocations` + `refund_repayment_claims` | Allocation menentukan cash drawer keluar vs external repayment claim; claim unverified open operational state; reversal diblokir bila claim verified (`src/sales-returns/reversal.ts`). | Seed hot: `created_at>=:T0`. State closure: `claims.status='unverified' AT H` tanpa batas umur. Closure: return, original payment allocation, cash session, journal verification, claim verification/cancellation audit. | **Tidak**. Claim eksternal bisa berumur >14 hari; fraud policy sendiri memonitor warning age 72 jam. | Hot: refunds/claims baru. Reference: old allocation target reversal/verification. Baseline effect: cash/clearing effect lama. Archive-only: verified/cancelled terminal claims tidak live-linked. | Verified claim blocks reversal; unverified claim dibatalkan saat reversal; cash refund memakai open session aktor/device sama; non-cash menunggu owner attestation. | **WS-03d**: unverified claims open-state seed eksplisit. **WS-03b/c**: claim baseline/open-state masuk exception gate. |
| `sales_return_reversals` | Reversal mengembalikan stock/money effects, membatalkan unverified claim; menunjuk return unik dan journal reversal. | `SELECT rr.* WHERE rr.created_at>=:T0 OR rr.return_id IN selected_returns OR rr.cash_session_id IN selected_cash_sessions`; closure journal/movement reversal rows. | **Tidak** bila return lama masih bisa direversal. | Hot/reference/baseline mengikuti return induk. Archive-only bila terminal tidak live-linked. | Reversal di cash session berbeda dari refund asal; verified claim blocks reversal; reversal movement `reversal_of` inventory movement. | **WS-03d**: reversal chain recursive sampai return/sale/inventory/journal. |
| `receivable_documents` | Open/partial receivable live financial state tanpa batas umur. Read model open items tanpa date cutoff (`src/receivables/read-models.ts`). Invoice dari sale atau opening balance. | State seed: `SELECT rd.* FROM receivable_documents rd JOIN receivable_outstanding_projection rod ON rod.receivable_id=rd.id WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor>0`. Plus hot `document_date/created_at>=:T0`, plus docs linked selected sale/payment/allocation/cancellation/customer exposure. | **Tidak**. Tail overdue arbitrer. | Hot: dokumen baru. Reference/live: semua open/partial lama. Baseline proof: opening positions + digest/highwater. Archive-only: paid/cancelled terminal tidak live-linked. | `original_amount_unknown`; opening-balance source; customer merge; due-date policy snapshot; sale_ref mandatory untuk sale source; journal linkage. | **WS-03d**: measurement tail + closure test opening-balance. **WS-03b/c**: baseline grain customer+origin location+document, bukan saldo customer saja. |
| `receivable_payment_documents` + tenders + allocations | Payment/reversal mengubah outstanding, cash drawer, clearing, journals, credit exposure. Satu payment menjangkau banyak invoice; reversal mirror original tenders/allocations. | Untuk selected receivable: `SELECT FROM receivable_payment_allocations pa JOIN receivable_payment_documents pd JOIN receivable_payment_tenders pt WHERE pa.receivable_id IN selected_receivables`. Complete per payment document dan reversal chain: reversal → target payment → all tenders/allocations. Plus hot/backdated `received_at`/`created_at`. | **Tidak**. Payment historis invoice open lama harus ikut; backdated payment dapat datang setelah cutoff dengan `received_at<T0`. | Baseline effect: allocations lama yang menentukan outstanding `T0`. Reference/live: payment docs masih dapat direversal/audit. Hot: payments `>=T0` by business effect. Archive-only: payment terminal invoice paid/cancelled tidak live-linked. | Multi-invoice payment; partial payment; reversal allocation negatif; backdating approval; counter vs backoffice cash-session semantics; tender settlement unverified; overpayment outcomes. | **WS-03d**: closure atomic per payment document, bukan per allocation row. **WS-03b/c**: baseline bedakan business `received_at` dan ingestion `created_at`. |
| `receivable_document_cancellations` + outstanding projection | Cancellation menentukan terminal outstanding; projection derived tetapi equation bergantung full lineage. | `WHERE receivable_id IN selected_receivables OR journal_id IN selected_journals OR created_at>=:T0`. Projection rebuild dari facts, bukan copy authority. | **Tidak** untuk invoice lama; ya* untuk hot activity. | Baseline effect/reference mengikuti invoice. Projection derived rebuild. Archive-only terminal cancellations tidak live-linked. | Cancellation valid hanya jika net payment zero; unique per receivable; reversal/correction journal. | **WS-03d**: cancellation lineage ikut saat invoice selected walau invoice archive-copy/reference. |
| `cash_sessions` | Session grup ekonomi atomik: drawer cash, sale tender, change, counter receivable payment/reversal, refund cash out, return reversal, journal cash lines, drawer variance, fraud AF-01. | Seed: `closed_at IS NULL` at `H`; overlap `opened_at < :H AND COALESCE(closed_at,:H) >= :T0`; referenced by selected sales/receivable payments/refunds/reversals/journal lines/drawer decisions. Reverse atomic closure: all rows financial operational + journal lines dengan `cash_session_id` untuk setiap selected session. | **Kondisional/Tidak**. Shift harian normal masuk 14 hari, tetapi stale open session atau closed session yang direferensikan tidak dibatasi umur. | Hot: sessions overlap window. Reference/live: open sessions berapa pun umurnya. Baseline effect: cash effects lama bila baseline per session dipakai. Archive-only: closed sessions terminal tidak live-linked. | Shared/stale open session; close setelah cutoff untuk transaksi pre-cutoff; reversal di session berbeda; drawer variance superseded/active chain. | **WS-03d**: tegaskan *copied cash session closed under all operational/journal rows affecting it* atau fail/quarantine. **WS-03b/c**: session-grain baseline bila full rows tidak copy. |
| `accounting_drawer_variance_decisions` | Decision memengaruhi cash account treatment dan audit close shift; active decision unik per session. | `WHERE cash_session_id IN selected_cash_sessions OR created_at>=:T0 OR status='active'`; closure journal/approval/session. | **Kondisional**. Biasanya dekat close date, tetapi open/late decision tail tidak dijamin. | Hot/reference mengikuti session. Baseline effect bila keputusan lama masuk cash/account baseline. Archive-only terminal old decisions tidak live-linked. | Superseded chain; active decision untuk closed session lama yang ditarik evidence; approval lineage. | **WS-03d**: decision chain complete per cash session. |
| `stock_opname_sessions/lines/observations/interim` | Active session memengaruhi inventory posting, menyimpan highwater/book qty/cost evidence. Posted sessions audit variance. | Seed active: `status IN ('draft','counting','in_review','approved')` tanpa batas umur. Seed hot: `created_at/posted_at/cancelled_at>=:T0`. Closure all lines/observations/interim untuk selected session; movements/adjustments/journals/approvals. | **Tidak** untuk active straddler; **Ya*** untuk sesi baru pasca-cutover bila baseline inventory benar. | Hot: sessions baru. Reference/live: active sessions. Baseline: inventory opening `T0`; optional session-specific baseline. Archive-only: posted/cancelled old sessions tidak live-linked. | `initial_movement_highwater_id<T0`; recount observations highwater berbeda; interim movements selama count; zero variance no journal; approval payload hash facts. | **WS-03b/c/d** harus memilih satu: close/cancel active opname sebelum freeze, copy delta movement sejak highwater, atau signed per-session baseline. Jangan diam-diam memakai baseline `T0`. |
| `inventory_adjustments` + reversals | Adjustment bridge opname/manual ke movement + journal; reversal memakai reversal movement/journal. | Seed hot `created_at>=:T0`; closure `opname_line_id`, `movement_id`, `journal_id`, approval; reversal target chain via `inventory_adjustment_reversals.adjustment_id`. | **Ya*** bila inventory baseline benar, tetapi audit/fraud/manual adjustment tail dapat menarik rows lama. | Hot/reference/baseline sesuai movement effect. Archive-only closed old adjustments tidak live-linked. | Zero-value adjustment no journal; manual vs opname source; reversal atomicity; qty-zero/value-delta forensic gate. | **WS-03d**: adjustment/reversal chain complete; **WS-03b/c** exception gates mencakup value-only/cost anomalies. |
| `accounting_journal_entries` + `journal_lines` | Immutable accounting ledger untuk sale, purchase, adjustment, receivable, settlement, return, opening balance, reversal/correction. Reports arbitrary range. Lines tidak pernah partial per journal. | Seed hot by business effect: `e.document_date>=:T0`; ingestion/membership seed: rows present before `H` termasuk backdated `<T0`. Closure: `source_type/source_id` selected documents; `reversal_of`/`correction_of` recursive; journal ids referenced domain rows; all lines `WHERE journal_id IN selected_journals`. | **Tidak** untuk reporting/audit arbitrary range; **Ya*** hanya hot operational journal list. | Baseline: account/dimension opening balances + digest at `T0`. Hot: journals effect `>=T0`. Reference/baseline-effect: backdated atau lineage-required journals `<T0`. Archive-only: closed old journals tidak live-linked, tersedia federated archive. | Backdated receivable payments; journal reversal/correction chains; opening balance journals; manual journals; source ids polymorphic; document_date vs posted_at mismatch. | **WS-03b/c**: baseline grain semua reconciliation-critical dimensions. **WS-03d**: journal chain closure atomic. **WS-03e**: federation exactly-once baseline vs copied baseline-effect rows. |
| `accounting_settlement_evidence` + clearing | Settlement evidence posts clearing settlement; clearing aging bergantung unresolved lots per dimensi. Evidence tidak menunjuk sale/payment origin, jadi seleksi per-invoice mustahil dari schema. | Hot: `created_at>=:T0` atau journal selected. Closure state: replay journal lines account `1020` per `(location,channel,bank)` sampai `T0` untuk unresolved debit lots dan credit excess. Include evidence rows/journals pembentuk open lots; otherwise signed baseline lots. | **Tidak**. Aging eksplisit punya bucket `>30` hari; provider settlement tail dapat melewati 14 hari. | Baseline: unresolved lot `(date,remaining,dimension)` + credit excess + digest. Hot/reference: settlement evidence/journal pasca-cutoff atau live-linked. Archive-only: settled/matched old evidence tidak live-linked. | `settled_at` dapat berbeda dari journal document date; partial settlements; fee; credit excess/over-settlement; custody config version; no direct sale linkage. | **WS-03b/c** exact clearing-lot schema. **WS-03e** clearing aging federation merge lots, bukan balances. **WS-03d** closure tidak boleh mengklaim direct sale lineage. |
| `accounting_opening_balance_batches/lines` | Opening balance sumber receivable opening invoices dan accounting genesis/cutover evidence. | Full reference bila masih ada receivable opening open/partial; otherwise hot/lineage closure via `opening_balance_batch_id,line_no`, batch journal, approval/evidence. | **Tidak** bila opening receivable masih open bertahun-tahun. | Reference copy generally; baseline proof accounting opening. Archive-only only after no live lineage. | Composite PK `(batch_id,line_no)`; journal line consistency checks; approved/posted states. | **WS-03d**: opening-balance lineage test wajib. |
| `fraud_sale_line_evidence` + `fraud_sale_payment_evidence` | Evidence exact per movement/allocation dipakai scanner, findings, payment/drawer reconciliation, exact migration validation. | `WHERE movement_id IN selected_movements` / `allocation_id IN selected_payment_allocations`; plus rows linked selected findings. | **Ya*** untuk scan rolling, tetapi unresolved findings/lineage membuat tidak selalu cukup. | Hot/reference mengikuti movement/allocation. Archive-only evidence untuk rows archive-only. | Evidence schema version; missing legacy evidence; bundle_out unsupported; exact evidence conflicts. | **WS-03d**: evidence tidak boleh copy tanpa parent movement/allocation; consistency counts. |
| `fraud_policy_*`, scan runs/checkpoints, findings/sources/reviews | Fraud state security/audit control. Unreviewed findings hidup lama; review chain immutable; scan checkpoints menentukan coverage. | Full reference: active policy/version lineage. Seed findings: `detected_at>=:T0` OR unreviewed at `H` OR source linked selected rows. Closure: scan run, sources, full review chain (`previous_review_id` recursive), audit event ids, quarantine rows. Checkpoints rebuild/derived. | **Tidak** untuk unresolved findings dan coverage proof. | Hot: new scans/findings. Reference/live: unresolved findings + lineage. Archive-only: reviewed terminal old findings tidak live-linked. Checkpoint derived. | Source types polymorphic (`sale_document`, `movement`, `sales_return_document`, `cash_session`, `audit_event`); generation/dedup; coverage complete/partial/failed; checkpoint highwater vs selective copy. | **WS-03b/c/d**: final pre-freeze scan-to-`H` atau explicit unscanned-tail quarantine. **WS-03d** checkpoint clamp tidak boleh silently skip archive evidence. |
| `approvals` + `audit_events` | Approval/audit authorization-evidence chain untuk high-risk writes, backdating, returns, opname, fraud reviews, backups, migration. Immutable. | Seed approvals: pending/unconsumed/valid at `H` plus `approval_id` referenced selected rows. Audit: `occurred_at>=:T0` plus `(object_type,object_id)` in selected object registry plus `approval_id`/correlation lineage plus audit ids referenced fraud reviews/policy/backup. | **Tidak** untuk pending/lineage tail; ya* untuk hot activity. | Hot: events/approvals recent. Reference: approvals/audits linked selected facts. Archive-only: old terminal audit detail reachable via archive hash/federated export. | Object ids polymorphic type-dependent; payload JSON/hash canonical; expired approvals; correlation chains; audit rows pre/post boundary untuk business fact sama. | **WS-03d**: polymorphic object registry, bukan FK-only closure. **WS-03b/c**: boundary manifest link archive audit terminal hash ke exact genesis audit event. |
| `posting_requests` + idempotency/key highwater | Idempotency registry mencegah replay/conflict dan integer key reuse setelah selective copy. | Hot/reference: keys for selected documents. Registry manifest: all source business/integer keys even archive-only, streaming/digest, sesuai WS-03d. | **Tidak** bila registry hanya hot; harus all-key manifest. | Hot rows only when linked; archive-only detail allowed, tetapi key metadata/highwater survive sebagai registry manifest. | SQLite rowid reuse; idempotency collision; long keys; result_json besar; keys dari archive tail. | **WS-03d** sudah kuat; audit menegaskan ini closure dependency, bukan optimization. |
| `attachments` + blobs/links/events | Payment/transaction evidence bagian audit/fraud/returns. Object registry runtime hanya `sale_document` dan `payment_allocation` (`src/attachments/object-registry.ts`). | Seed: links whose `(object_type,object_id)` target selected sale/payment; active review/quarantine states; attachment events/blobs closure recursive. | **Kondisional**. Hot window mungkin cukup, tetapi evidence untuk old selected sale/payment harus ikut berapa pun umurnya. | Hot/reference: attachments linked live facts atau active review. Archive-only: evidence linked archive-only terminal rows. | Blob dedup sha256; tombstoned/quarantined; bytes stored outside DB; object ids polymorphic; access/location scopes. | **WS-03d**: blob bytes/copy manifest closure dengan DB rows. **WS-03e**: archive projection expose evidence metadata tanpa melemahkan byte integrity. |
| Master/current config: locations/items/customers/credit policies/payment channels/banks/COA/posting rules/auth/config/sequences | Parent identity + current behavior seluruh domain; small vs 2.9m sales; numbering/config tidak boleh reset. | Full reference copy plus freeze reconcile. Exceptions hanya ephemeral/reviewed backup/key state sesuai WS-03d. | **Ya**, karena tidak date-scoped. | Full reference, bukan baseline/hot. Inactive/merged rows tetap ikut jika referenced. | Customer merge lineage; inactive item/channel masih referenced; auth secret/device posture; sequence highwater. | **WS-03d** sudah mencakup; jangan mengecualikan inactive master yang masih FK/audit referenced. |

## 3. Analisis domain kritis

### 3.1 Sales-return lintas boundary adalah masalah operational, bukan reporting

Bukti konkret di HEAD:

- `getReturnableSale` mengambil semua movement `type='sale'` untuk `referenceSaleRef` tanpa filter tanggal.
- Sale ditolak bila tidak ada sale journal non-reversal, ada receivable/financing shape, payment sum mismatch, atau movement reversal.
- Remaining qty dihitung dengan menjumlahkan seluruh return lines non-reversed untuk original movement.
- `postSalesReturn` kemudian memvalidasi original payment allocation bila diberikan dan membaca open cash session untuk cash refund.

Dengan demikian selector ideal untuk seluruh sale yang masih potentially returnable secara behavior saat ini secara konseptual adalah:

```sql
WITH sale_movements AS (
  SELECT ref_id, id AS movement_id, item_id,
         CASE WHEN qty_scaled < 0 THEN -qty_scaled ELSE qty_scaled END AS original_qty
  FROM movements
  WHERE type = 'sale'
), returned AS (
  SELECT l.original_movement_id, SUM(l.qty_scaled) AS returned_qty
  FROM sales_return_lines l
  JOIN sales_return_documents d ON d.id = l.return_id
  LEFT JOIN sales_return_reversals r ON r.return_id = d.id
  WHERE r.id IS NULL
  GROUP BY l.original_movement_id
), reversed AS (
  SELECT DISTINCT reversal_of AS movement_id FROM movements WHERE type='reversal'
)
SELECT DISTINCT sd.ref_id
FROM sale_documents sd
JOIN sale_movements sm ON sm.ref_id = sd.ref_id
LEFT JOIN returned rt ON rt.original_movement_id = sm.movement_id
WHERE COALESCE(rt.returned_qty,0) < sm.original_qty
  AND NOT EXISTS (SELECT 1 FROM reversed rv WHERE rv.movement_id = sm.movement_id)
  AND NOT EXISTS (SELECT 1 FROM receivable_documents rd WHERE rd.sale_ref = sd.ref_id)
  AND EXISTS (
    SELECT 1 FROM accounting_journal_entries je
    WHERE je.source_type='sale' AND je.source_id='sale:'||sd.ref_id AND je.reversal_of IS NULL
  );
```

Selector itu berpotensi mencakup hampir seluruh history yang belum pernah diretur. Pada skala ±2,9 juta sales/10 tahun, menjadikannya hot copy menghapus manfaat cutoff. Karena itu ada tiga opsi desain yang harus dipilih eksplisit:

1. **Federated operational return resolver**: return service dapat membaca archive exact projection/read-only untuk menilai eligibility, lalu membuat hot return yang membawa signed evidence capsule/digest ke exact DB. Ini perlu workstream baru atau perluasan tegas WS-03e, karena WS-03e sekarang berfokus reporting/read models, bukan mutation precondition.
2. **Signed returnable evidence capsule** per sale lama: precomputed remaining qty/payment/journal/cost snapshot di-copy ringkas. Ini menghindari full row copy, tetapi capsule harus berubah/invalidasi deterministic saat return/reversal baru dan masih memerlukan desain runtime baru.
3. **Owner policy max return age**: secara bisnis membatasi return anchored misalnya X hari. Ini paling sederhana tetapi mengubah behavior yang saat ini tidak memiliki expiry; bukan keputusan teknis dan harus owner-approved.

Tanpa salah satu opsi di atas, archive-cutoff **belum closure-complete** walaupun semua matrix lain benar.

### 3.2 Cash session harus atomic atau tidak sama sekali

Equation drawer expected cash di HEAD mencakup:

```text
opening_float
+ cash-affecting sale payment allocations
- sale change
+ counter receivable payment drawer tenders net change
- counter receivable reversal drawer tenders net change
- drawer cash refunds
+ drawer cash refund reversals
```

`reconcileCashSessionJournal` juga membandingkan komponen operational itu dengan journal cash lines per source type. Karena itu selector berikut tidak cukup:

```sql
-- TIDAK CUKUP:
SELECT * FROM cash_sessions WHERE opened_at >= :T0 OR closed_at >= :T0;
```

Selector minimum yang benar secara konseptual:

```sql
WITH selected_sessions AS (
  SELECT id FROM cash_sessions
  WHERE closed_at IS NULL                       -- open at H, any age
     OR opened_at < :H AND COALESCE(closed_at,:H) >= :T0
     OR id IN (SELECT cash_session_id FROM sale_documents WHERE ref_id IN selected_sales)
     OR id IN (SELECT cash_session_id FROM receivable_payment_documents WHERE id IN selected_receivable_payments)
     OR id IN (SELECT cash_session_id FROM refund_allocations WHERE id IN selected_refunds)
     OR id IN (SELECT cash_session_id FROM sales_return_reversals WHERE id IN selected_return_reversals)
     OR id IN (SELECT cash_session_id FROM accounting_journal_lines WHERE journal_id IN selected_journals)
), session_facts AS (
  SELECT sd.ref_id AS sale_ref, NULL AS payment_id, NULL AS return_id
  FROM sale_documents sd WHERE sd.cash_session_id IN (SELECT id FROM selected_sessions)
  UNION ALL
  SELECT NULL, pd.id, NULL FROM receivable_payment_documents pd
  WHERE pd.cash_session_id IN (SELECT id FROM selected_sessions)
  UNION ALL
  SELECT NULL, NULL, ra.return_id FROM refund_allocations ra
  WHERE ra.cash_session_id IN (SELECT id FROM selected_sessions)
)
-- lalu expand ke allocations, tenders, journals, drawer decisions, approvals, audit.
```

Bila closure penuh ini terlalu besar karena session tidak ditutup lama, opsi aman hanya: **close/reconcile session sebelum freeze**, atau **quarantine migration**. Membuat baseline per-session tanpa rows detail secara teknis mungkin, tetapi harus menyimpan decomposition per source type dan digest, bukan hanya expected total; jika tidak, drawer reconciliation pasca-cutover tidak dapat dibuktikan.

### 3.3 Opname active highwater tidak sama dengan inventory baseline `T0`

New opname pasca-cutover dapat bekerja bila stock baseline `T0` benar: book qty masa depan adalah baseline `T0` + copied movements `[T0,highwater]`. Tetapi active session yang dibuat pre-cutoff menyimpan `initial_movement_highwater_id=H0`. Book qty observation dihitung pada `H0`, bukan `T0`. Ada tiga kelas rows:

1. movements `<=H0` — harus menghasilkan book qty pada `H0`;
2. movements `(H0,T0)` — bukan bagian book qty awal, tetapi dapat menjadi interim conflict;
3. movements `>=T0` — hot copied movements.

Baseline inventory tunggal pada `T0` menggabungkan kelas 1+2, sehingga salah untuk book qty pada `H0`. Solusi yang valid:

- **owner/operator close atau cancel seluruh active opname sebelum freeze** — paling sederhana dan harus menjadi preferred operational precondition;
- atau **copy movement delta yang diperlukan** untuk item/session active dan derive per-session baseline `H0` signed;
- atau simpan **per-session book baseline** untuk setiap line pada `H0` berdasarkan evidence source, dengan digest dan exception gate.

Tidak ada opsi "biarkan saja"; itu salah secara matematis.

Catatan fairness terhadap desain existing: WS-03e §5.11 sudah mengakui arah yang benar untuk *reporting* — `bookQty`/cost pada highwater pre-cutover "harus direkonstruksi dari archive/baseline evidence, bukan discan ulang". Namun itu kontrak read-model. Yang belum dijawab adalah **operational posting path**: `src/opname/stock.ts` saat ini men-scan `movements` live di DB yang sama. Setelah cutover, scan itu membaca exact DB yang tidak memuat movements `<T0`. WS-03e tidak mendefinisikan bagaimana service posting memakai reconstructed evidence; itu tetap harus menjadi amendment WS-03b/c/d seperti di atas.

### 3.4 Receivable dan accounting baseline grain

Receivable operational equation tidak dapat disederhanakan menjadi saldo per customer. Grain minimum closure:

```text
customer_id, origin_location_id, receivable_id/document_no,
initial_outstanding, net allocation payment/reversal, cancellation,
last payment date, due date, policy snapshot hash, journal lineage digest
```

Accounting baseline juga tidak cukup `account+location`. Grain minimum per account harus mempertahankan dimensi yang dipakai reconciliation:

- cash account `1000`: `cash_session_id`, location, source lineage digest;
- receivable account `1100`: `counterparty_type/id`, `origin_location_id`;
- inventory account `1200`: `item_id`, `location_id`;
- clearing account `1020`: `location_id`, `payment_channel_code`, `bank_id`, unresolved lot date/remaining;
- semua accounts: debit/credit/balance per dimensi signifikan + highwater + source journal digest.

Jika grain ini tidak dipertahankan, exact DB pasca-cutover dapat menghasilkan trial balance yang benar secara total tetapi gagal reconciliation operational-vs-journal dan audit dimension detail.

### 3.5 Clearing lots dan settlement evidence

Clearing aging saat ini dilakukan dengan replay financial lines account `1020`; debit membuat lot, credit consuming oldest lot, credit excess disimpan terpisah. Karena settlement evidence hanya membawa channel/bank/gross/fee/net/settled_at/reference dan tidak menunjuk payment allocation atau sale, closure tidak dapat memilih hanya settlement yang berkaitan dengan sale hot. Selector aman adalah dimension-level replay:

```sql
SELECT e.document_date, e.posted_at, e.id AS journal_id, l.line_no,
       l.debit_minor, l.credit_minor,
       l.location_id, l.payment_channel_code, l.bank_id
FROM accounting_journal_entries e
JOIN accounting_journal_lines l ON l.journal_id=e.id
WHERE l.account_code_snapshot='1020'
  AND e.document_date < :T0
ORDER BY e.document_date, e.posted_at, e.journal_no, l.line_no;
```

Hasil replay menjadi baseline lots signed. Jika unresolved lot original rows ikut copied sebagai baseline-effect/reference, manifest harus menandai mereka supaya tidak double-count oleh federated report.

### 3.6 Fraud/audit evidence closure

Fraud source rows dapat menunjuk `sale_document`, `movement`, `sales_return_document`, `cash_session`, atau `audit_event`. Audit events sendiri memakai `object_type/object_id` polymorphic. Attachment links juga polymorphic walau object registry runtime saat ini terbatas sale/payment allocation. Karena itu closure implementation harus mempunyai object resolver declarative per object type:

```text
sale_document         -> sale_documents.ref_id
payment_allocation    -> payment_allocations.id + parent sale
movement              -> movements.id
sales_return_document -> sales_return_documents.id
cash_session          -> cash_sessions.id
audit_event           -> audit_events.id
journal               -> accounting_journal_entries.id
```

Setiap resolver menghasilkan canonical object identity dan reverse closure edges. Tanpa resolver ini, FK-based copy graph akan false-negative.

Untuk fraud scan coverage, ada dua keputusan yang harus eksplisit:

1. jalankan final complete scan sampai `H` sebelum seal dan copy unresolved findings plus lineage; atau
2. tandai archive tail sebagai unscanned/quarantined dan buat owner decision.

Memajukan checkpoint ke `H` pada hot DB tanpa salah satu langkah itu berarti evidence archive-only tidak pernah dipindai tetapi sistem tampak up-to-date.

## 4. Edge cases lintas boundary yang wajib masuk test matrix

1. Exact-`T0` sale/movement/journal/payment: harus exactly-once dan tidak masuk baseline.
2. Backdated receivable payment `received_at<T0` yang diinput setelah `T0` tetapi sebelum `H`: business effect pre-cutoff, ingestion pre-`H`; harus baseline-effect/reference tanpa double-count.
3. Payment reversal pasca-`T0` untuk payment pre-`T0`: reversal hot, target payment/reference atau baseline-effect closure.
4. Return pasca-`T0` untuk sale pre-`T0`: blocked unless operational resolver/capsule/policy dipilih.
5. Return reversal pada cash session berbeda dari refund asal.
6. Claim external refund unverified berumur >14 hari pada `H`.
7. Open cash session berumur >14 hari; session ditutup setelah cutoff tetapi berisi transaksi pre/post cutoff.
8. Active opname `H0<T0` dengan movements interim `(H0,T0)` dan `>=T0`.
9. Transfer lintas lokasi di sekitar boundary: satu row movement memengaruhi dua lokasi dan tidak boleh di-split/double-count.
10. Movement reversal chain dengan original archive-only dan reversal hot.
11. Journal reversal/correction chain lintas boundary, termasuk opening balance.
12. Backdated journal document date dengan `posted_at` berbeda; malformed/future/cluster timestamps harus quarantine/exception, bukan silent correction.
13. Clearing debit lot pre-`T0` yang partly settled post-`T0`; credit excess pre-`T0`; fee settlement.
14. Fraud finding pre-`T0` unreviewed yang source-nya archive-only; review pasca-cutoff memerlukan evidence visibility.
15. Audit/approval rows pre-`T0` yang direferensikan dokumen hot atau backdated approval.
16. Attachment untuk old sale yang menjadi return/payment evidence; blob dedup sha256.
17. Customer merge/credit policy/hold state mempengaruhi open receivable exposure walau rows master kecil.
18. Rowid integer tail archive-only (`movements.id`, `payment_allocations.id`, audit/finding ids) tidak boleh direuse; highwater manifest wajib enforced.
19. `original_amount_unknown` opening receivable: amount evidence incomplete tetapi live state/hold tetap perlu closure.
20. Bundle/composite legacy movement shapes yang tidak didukung return runtime tetapi masih evidence historis.

## 5. Measurement production minimum sebelum GO

Selain measurement yang sudah diminta dokumen sizing, closure gate harus menghasilkan signed/witnessed counts dan age histogram untuk:

```sql
-- open/partial receivable tail
SELECT derived_status, COUNT(*), MIN(document_date), MAX(due_date), SUM(outstanding_minor)
FROM receivable_documents rd JOIN receivable_outstanding_projection rod ON rod.receivable_id=rd.id
WHERE derived_status IN ('open','partial') AND outstanding_minor>0
GROUP BY derived_status;

-- allocations/payments pre-T0 yang akan ditarik oleh open receivables
SELECT COUNT(*) AS allocation_rows, COUNT(DISTINCT payment_document_id) AS payment_docs,
       MIN(pd.received_at), MAX(pd.received_at)
FROM receivable_payment_allocations pa
JOIN receivable_payment_documents pd ON pd.id=pa.payment_document_id
WHERE pa.receivable_id IN (open_receivable_ids)
  AND pd.received_at < :T0;

-- unverified refund claims tail
SELECT COUNT(*), MIN(created_at), MAX(created_at), SUM(amount_minor)
FROM refund_repayment_claims WHERE status='unverified';

-- open cash sessions tail
SELECT COUNT(*), MIN(opened_at), MAX(opened_at)
FROM cash_sessions WHERE closed_at IS NULL;

-- active opname highwater gap
SELECT COUNT(*), MIN(initial_movement_highwater_id), MAX(initial_movement_highwater_id)
FROM stock_opname_sessions
WHERE status IN ('draft','counting','in_review','approved');

-- unresolved clearing lots di T0, direplay dari journal lines account 1020
-- output wajib per location/channel/bank: count lots, oldest date, remaining minor, credit excess.

-- unreviewed fraud findings tail
SELECT COUNT(*), MIN(detected_at), MAX(detected_at)
FROM fraud_findings f
WHERE NOT EXISTS (SELECT 1 FROM fraud_finding_reviews r WHERE r.finding_id=f.id);

-- potentially returnable pre-T0 sales menurut selector §3.1
-- wajib count + digest + estimasi bytes; angka ini adalah blocker sizing bila policy copy dipilih.
```

Bila salah satu tail menarik rows pre-cutoff dalam jumlah besar, engine tidak boleh "tetap GO karena 14 hari". Itu harus masuk owner decision/quarantine.

## 6. Amendment yang dibutuhkan per workstream

### WS-03b/c — boundary manifest dan opening baselines

1. Tambahkan **canonical time contract per entity**: `sale_documents.created_at`, `movements.created_at`, returns `created_at`, receivable documents `document_date`, payments `received_at` + ingestion `created_at`, journals `document_date` + ingestion `posted_at`, settlement `settled_at` + journal document date, cash `opened_at/closed_at`, opname `created_at/posted_at/counted_at`. Manifest harus menyatakan mana business effect time dan mana ingestion key.
2. Perluas accounting baseline grain dari akun/lokasi menjadi **dimension-aware baseline** untuk cash session, counterparty/origin location, item/location, channel/bank/location, dan unresolved clearing lots.
3. Tambahkan explicit **cash-session closure/baseline schema** atau rule fail-closed bahwa cash session hanya boleh copy bila full atomic rows tersedia.
4. Tambahkan explicit **active-opname highwater rule**: force close/cancel, per-session baseline, atau delta copy; salah satu harus dipilih sebelum signing.
5. Tambahkan **returnable-sale boundary artifact/policy** ke manifest: resolver version/capsule digest/max-age owner decision. Tanpa field ini boundary tidak menjawab operational correctness.
6. Tambahkan fraud scan coverage declaration: `scannedThroughH=true` dengan scan-run evidence, atau `unscannedArchiveTail=quarantined` dengan owner acceptance.

### WS-03d — copy-forward execution engine

1. Ubah graph menjadi explicitly **atomic closure groups**:
   - sale group: sale + all movement lines + all payment allocations + sale journal + fraud evidence + attachments;
   - return group: return + all lines + refund allocation + claim + reversal + original sale/payment/movement/journal;
   - receivable payment group: payment document + all tenders + all allocations + reversal chain + journal + invoices touched;
   - cash session group: session + all financial operational rows + journal lines + drawer decisions;
   - opname group: session + lines + observations + interim movements + adjustments + journals/approvals;
   - journal group: entry + all lines + reversal/correction closure;
   - fraud finding group: finding + sources + scan run + full review chain + audit events.
2. Implement polymorphic resolver untuk attachment/audit/fraud source object references; FK closure saja tidak cukup.
3. Tambahkan hard stop bila potential-returnable selector/copy inflation melebihi threshold atau bila resolver operational lintas archive belum diputuskan.
4. Checkpoint fraud tidak boleh maju ke `H` tanpa evidence final archive scan/unscanned-tail decision.
5. Rebuild projections harus membedakan fact rows `BASELINE_EFFECT` yang physically copied dari baseline artifact; test double-count exactly-once wajib.
6. Key highwater/idempotency registry adalah correctness dependency dan harus diverifikasi pada finalization, bukan optional operational hardening.

### WS-03e — federated reporting bridge

Fairness note: desain WS-03e existing sudah menutup beberapa titik yang audit ini semula duga gap — §5.7 melarang merge age-bucket archive/exact sebagai angka final dan menyatakan baseline unresolved lots wajib; §5.9-5.11 sudah memakai baseline-aware opening equations dan provenance untuk kartu stok/piutang/opname reporting. Amendment di bawah hanya untuk gap yang tersisa:

1. Nyatakan tegas scope boundary: WS-03e menyelesaikan **reporting/read-only federation**, bukan operational mutation precondition. Sales-return anchored lookup memerlukan salah satu: perluasan scope, workstream baru, evidence capsule, atau owner return-age policy. Konsekuensi sama berlaku untuk opname posting path (lihat §3.3) — reconstruction evidence yang WS-03e definisikan untuk read-model belum punya konsumer operational.
2. Federation exactly-once harus memahami rows physically copied tetapi classified `BASELINE_EFFECT`/`REFERENCE_COPY`; union naif exact+archive akan double-count. Desain existing membahas provenance archive/exact per row, tetapi belum menyebut partition class copy-forward sebagai input dedupe — ini perlu eksplisit karena WS-03d memang akan physically copy sebagian rows pre-`T0`.
3. Reporting export harus include selection partition counts/digests sehingga auditor dapat membedakan hot exact, baseline effect, reference copy, dan archive-only.

### Dokumen owner/program lintas WS

1. Jangan menyebut "14 hari cukup" tanpa qualifier. Kalimat yang aman: **14 hari adalah hot activity seed; state/lineage closure tanpa batas umur tetap wajib.**
2. Owner decision packet harus meminta keputusan eksplisit untuk returnable sale strategy, active opname precondition, stale open cash session, final fraud scan coverage, dan unresolved clearing tail.
3. Semua measurement §5 harus menjadi GO gate signed/witnessed sebelum freeze implementation dibuka.

## 7. Acceptance criteria closure-audit ini

Desain implementation boleh dianggap menjawab audit ini hanya bila:

- matrix di atas direpresentasikan sebagai executable selection rules/fixtures, bukan hanya prose;
- negative fixture membuktikan tidak ada double-count/gap untuk setiap edge case §4;
- returnable-sale strategy dipilih dan diuji end-to-end untuk sale pre-`T0`;
- cash session atomicity, receivable full allocation lineage, active opname highwater, dan clearing lot continuity lulus invariant reconciliation;
- fraud/audit/attachment polymorphic closure lulus resolver coverage test;
- boundary manifest menyimpan classification counts/digests per partition (`EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`) dan exception resolutions;
- archive/federated reports reconcile ke full-history oracle pada fixture lintas boundary;
- tidak ada klaim production GO sebelum rehearsal pada selection aktual × safety factor dan `npm run verify` hijau pada implementation HEAD.

## 8. Batasan audit

Audit ini berbasis HEAD `c533034` dan dokumen desain yang ada pada worktree. Saya tidak menjalankan production measurement karena dataset produksi tidak tersedia di lane ini; selector dan volume tail di §5 masih harus diukur dari frozen production snapshot. Audit ini juga tidak membuka implementation freeze dan tidak menilai kelayakan performa EM6 streaming selain sebagaimana closure mempengaruhi selection volume.
