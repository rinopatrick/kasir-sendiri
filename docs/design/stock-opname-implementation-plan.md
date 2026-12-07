# `stock-opname` Implementation Plan

> **For agentic workers:** dokumen ini adalah executable implementation plan, bukan izin implementasi. Gunakan `executing-plans` hanya setelah Patrick/owner eksplisit memberi izin execution dan owner gates blocking di §3 terjawab tertulis. Seluruh nomor migration di dokumen ini adalah **lane-local/provisional** dan wajib di-renumber oleh orchestrator saat integrasi.

**Goal:** membangun stock opname dan koreksi stok yang exact, immutable, reversal-only, permissioned, approval-backed, atomic dengan movement/journal/audit/idempotency, serta dapat dilacak dari count fisik sampai adjustment document, reversal, journal, laporan, dan anti-fraud evidence.

**Architecture:** memakai exact quantity scale-6 dan money minor scale-2 sebagai canonical domain contract, menambahkan schema opname/adjustment additive di atas schema current, membangun lifecycle session/count/review/posting sebagai service serial bertransaksi `BEGIN IMMEDIATE`, lalu mengekspos HTTP dan UI minimum. Posting tidak pernah otomatis; satu session posting menghasilkan first-class adjustment documents, movement `adjust`, journal accounting, approval consumption, audit, dan idempotency result dalam satu transaction all-or-nothing.

**Tech stack:** Node.js TypeScript, SQLite `node:sqlite`, React/Vite client, `node:test`, browser QA harness existing, bigint exact primitives di `src/lib/exact-values.ts`/`src/lib/exact-number.ts`.

**Source spec:** `docs/design/stock-opname-implementation-spec.md`

## 1. Sumber otoritas, precedence, dan baseline

### 1.1 Sumber yang dipakai

| Dokumen/kode | Peran dalam plan ini |
|---|---|
| `docs/design/stock-opname-implementation-spec.md` | Spec utama lifecycle, count contract, conflict policy, posting/valuation/reversal, permission, API/UI/reporting, schema logical, tests, owner gates, acceptance criteria §21. |
| `docs/design/refund-opname-implementation-sequencing-plan.md` | Sequencing lintas modul, prerequisite exact movement, overlap XG, serial/parallel doctrine, dan provisional migration ordering. |
| `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` | Owner decision accepted untuk numeric scale, stock-opname control floor, serial migration, lane-local numbering, dan gates yang tidak boleh dibuka ulang. |
| `docs/design/exact-money-transitional-api-boundary.md` | Canonical decimal-string grammar, semantic separation money/quantity/percent, serialization exact values, dan transitional legacy boundary. |
| `docs/design/receivables-core-implementation-plan.md` | Format executable plan yang dipakai dokumen ini: dependency graph, migration warning, integration boundaries, serial task breakdown, acceptance matrix, owner gates, checkpoints. |
| `src/lib/exact-values.ts` | Canonical `MoneyMinor` scale 2, `Quantity` scale 6, parser/serializer, exact arithmetic, half-up multiplication, dan transitional conflict detection. |
| `src/lib/exact-number.ts`, `src/lib/sqlite-bigint.ts` | Exact decimal/rational arithmetic dan bigint-safe SQLite reads. |
| `src/db/schema.ts` + migration files v1-v14 | Current schema authority. Current `SCHEMA_VERSION` adalah **14**. |
| `src/posting.ts` | Existing immutable movement posting, `BEGIN IMMEDIATE`, posting idempotency envelope, adjustment/reversal legacy semantics, document-ref anti-pattern yang tidak boleh disalin. |
| `src/accounting/inventory-posting.ts` | Existing adjustment/reversal journal seam; current wrappers return `void` dan masih memakai legacy float conversion, sehingga perlu exact seam baru/ammendment terkontrol. |
| `src/accounting/journal-service.ts`, `src/accounting/posting-rules.ts` | Accounting posting atomicity, immutable journal, posting-rule slots, adjustment journal lines. |
| `src/identity/authorization.ts`, `src/identity/approvals.ts`, `src/identity/permission-registry.ts`, `src/identity/audit.ts` | Permission/location/remote/PIN enforcement, policy overlay, approval lifecycle, canonical payload validators, audit append-only. |
| `src/server/http.ts`, `src/server/router.ts`, `src/server/receivables-routes.ts` | HTTP/router/CSRF/permission integration pattern. |

### 1.2 Baseline corrections yang mengikat

1. Spec opname ditulis saat baseline schema v12; sequencing plan ditulis saat schema v13. Baseline branch ini adalah commit `dcb115d` dengan `SCHEMA_VERSION = 14` karena receivables migration sudah ada. Implementation tidak boleh menurunkan baseline atau menganggap v12/v13 masih current.
2. ADR 0014 sudah memutuskan numeric scale: IDR money minor scale **2**, quantity scale **6**, percent/rate scale **6**. Jangan membuka ulang OP-G1 untuk scale dasar. Yang masih blocking adalah exact movement schema/write path aktual, bukan keputusan scale.
3. ADR 0014 juga sudah memutuskan control floor opname: blind default, recount ideal actor berbeda dengan exception bertanda, semua posting opname/reversal approval, negative manual adjustment universal approval, positive manual correction threshold zero, satu active session/location, conflict policy conservative, `count_snapshot_cost`, positive opname tanpa explicit cost bebas, zero-value `not_required_zero_value`, cashier tanpa akses default/password-session only, dan explicit item list canonical. Jangan membuka ulang floor ini.
4. Placeholder migration v18/v19 pada sequencing plan adalah conceptual ordering, bukan nomor final. Karena current schema sekarang v14, plan ini memakai label lane-local `v15-opname-session` dan `v16-opname-adjustment`; orchestrator wajib renumber terhadap `main` aktual.
5. `movements` current masih memakai `qty REAL`, `unit_cost REAL`, `unit_price REAL`, dan `movement_stock` floating `SUM(qty)`. Posting opname/manual correction exact tidak boleh dibangun sebagai `REAL` baru atau mengonversi float legacy menjadi truth baru. Exact movement migration/write seam adalah prerequisite hard.
6. `postAdjustmentInventoryJournal` dan `postInventoryReversalJournal` current mengembalikan `void` dan memakai `legacyQtyCostMinor` float-based. Opname memerlukan exact journal seam yang mengembalikan `PostedJournalResult`/state zero-value secara eksplisit; `journal_id` tidak boleh diisi dari query heuristic.
7. `evaluateActionPolicy` current menerima `amountMinor` sebagai JS safe integer `number`. Spec opname melarang saturasi bigint→number. Implementation harus menambah exact policy evaluation path berbasis `bigint`/decimal string tanpa merubah semantics rule existing.
8. `executePosting` current memakai hash stable-stringify legacy, sedangkan approval memakai `canonicalPayloadHash` versioned. Jangan mengubah hash posting legacy karena dapat mem-break replay lintas deploy. Opname memakai mutation envelope baru yang canonical-approval-grade untuk key baru, tanpa mengubah row legacy.
9. Spec API minimum tidak mencantumkan `reason` pada input post opname, tetapi approval payload exact di spec §11.2 mengandung `reason`. Contract executable di plan ini menambahkan `reason` wajib non-empty max 500 pada `POST /api/opname/sessions/:id/post`; ini koreksi mechanical agar payload approval dapat divalidasi, bukan scope produk baru.
10. Spec schema tidak memiliki kolom idempotency untuk setiap lifecycle mutation. Plan ini memakai canonical mutation envelope dengan key internal deterministik untuk transition selain create/count/post/manual/reversal, sehingga retry tidak menggandakan effect. Endpoint tetap memakai idempotency key client pada lima mutation yang spec memang menyebut key-nya.

## 2. Global constraints

Setiap task mengikat constraints berikut walau tidak diulang verbatim:

- Quantity canonical scale **6**; input/output API decimal string; domain bigint scaled integer; SQLite exact integer representation. Tidak ada raw JSON number, JS `Number` arithmetic, float, `REAL` baru, epsilon baru, exponent, plus sign, thousands separator, atau negative zero pada exact boundary.
- IDR money canonical minor scale **2/sen**; API/canonical JSON integer decimal string; domain bigint; SQLite `INTEGER` dibaca dengan `setReadBigInts(true)` dan `exactSqliteBigInt`.
- Count unsigned `>= 0` dengan maksimal 6 fractional digits. Manual correction signed non-zero dengan regex exact dari spec. Variance signed selalu `countedQty - bookQty` dalam integer scale-6.
- `MoneyMinor`, `Quantity`, dan `PercentRate` adalah semantic types berbeda. Tidak boleh saling menggantikan hanya karena sama-sama numeric.
- Count submission tidak mengubah stock/movement/journal. Review/approval tidak mengubah stock/movement/journal. Hanya endpoint post eksplisit yang boleh memposting adjustment.
- Semua posted adjustment, reversal evidence, count observations, movements, journals, dan audit facts immutable. Koreksi kesalahan adalah reversal/counter-entry baru.
- Satu active session per location untuk V1. `draft`, `counting`, `in_review`, dan `approved` adalah active states; `posted`/`cancelled` terminal.
- Mode count immutable setelah activation. Blind count redaction dilakukan server-side. Visible count memerlukan permission opname yang relevan dan `inventory.stock.read`; cost/value tetap memerlukan `inventory.cost.read`.
- `count_snapshot_cost` adalah valuation timing V1 sesuai ADR 0014. Positive opname tidak menerima explicit cost bebas.
- Sale/purchase/transfer boleh berjalan selama session dan dicatat sebagai interim evidence. Standalone adjust/reversal untuk item+location active diblokir. Conflict lain fail-closed.
- Semua mutation sensitive memakai server-side permission, location/device scope, CSRF pada HTTP, audit write dalam transaction yang sama, compare-and-swap version/status, dan idempotency/conflict semantics truthful.
- Approval tidak menggantikan base permission. Requester tidak boleh self-approve. Preflight approval di luar business transaction; consume atomically di dalam transaction business effect.
- Implementation runtime/schema serial. Satu writing implementation subagent per task bila owner nanti mengizinkan subagent; tidak ada parallel writers.
- Verifikasi default implementation lane adalah `npm run verify`; browser acceptance memakai `npm run test:browser` atau harness turunannya. Docs-only plan ini sendiri tidak mengklaim runtime verification.
- Import Excel/CSV, batch/expiry, attachment blob/foto, multi-location session, parallel session, offline queue, barcode camera native, quantity-threshold policy metrics, configurable reason taxonomy, account-per-reason, dan maintenance batch repair adalah non-goals V1.

## 3. Execution preconditions dan hard-stop contract

### 3.1 Owner/orchestrator gates yang harus tertutup sebelum implementation runtime dimulai

Format mengikuti decision doc 0014. “Blocking scope” berarti lane berhenti, bukan improvisasi.

| Gate | Exact decision needed | Blocking scope | Conservative baseline yang tidak boleh di-longgarkan diam-diam |
|---|---|---|---|
| XG-3/OP-G8 | Matrix exact user/role untuk semua operational keys dan decide keys opname/adjustment per location/remote/password-vs-PIN, termasuk apakah count-only staff non-cashier dipakai. | Role seed/user grant production, activation UI/HTTP untuk actor nyata. | Cashier tanpa akses default; count/review/post password-session only; admin tidak default post approval/reversal/cost; tidak ada PIN allowance baru. |
| OP-G11 | Konfirmasi factual saat implementation bahwa batch/expiry memang belum ada di baseline current. Bila sudah ada, spec harus direvisi. | Seluruh implementation domain/schema. | Jangan aggregate batch diam-diam. Stop bila batch/expiry muncul. |
| OP-G12 | Apakah `in_review→approved` untuk variance non-zero harus actor berbeda dari counter accepted observation. | Review approval enforcement di Task 5. | Recommended ya; bila staffing exception diizinkan, `same_actor_recount`/same-actor review harus terlihat eksplisit, bukan disembunyikan. |
| OP-G3 exception | Prosedur exact owner-approved exception untuk staffing kecil bila recount actor sama, termasuk review evidence. | Hanya saat exception dipakai; base implementation dapat menandai same-actor. | Recount ideal actor berbeda; exception ditandai `same_actor_recount=true`/derived evidence. |
| OP-G14 newly discovered | Apakah “universal approval” dan “positive manual correction threshold zero” berarti universal termasuk zero-value quantity effect, atau strictly amount-only `amount_minor > 0`. | Posting policy seed/validation Task 7 dan Task 9. | Conservative interpretation plan: gunakan policy rule tanpa limit (`NULL`) untuk universal approval pada opname/reversal/negative correction dan positive correction selama owner belum menetapkan angka lain, sehingga zero-cost manipulation tidak bypass approval. Jangan mengarang angka rupiah. |
| XG-4 | Final migration order/renumber setelah exact-money/receivables integration aktual. | Setiap migration opname. | Label v15/v16 di sini lane-local saja. |
| XG-6/exact representation | XG-6 exact: reconcile v13 customer-credit `*_minor` TEXT storage dengan canonical SQLite integer representation; untuk opname, kontrak equivalent berlaku pada representasi integer exact movement migration. | Count/book qty/valuation/posting apa pun. | Tidak ada truth quantity/money baru berbasis `REAL` atau TEXT-minor ambiguous. |
| Exact-money operational gates | Legacy REAL cleansing, migration execution mode, rollback acceptance, posting idempotency compatibility, API compatibility window sepanjang menyentuh movement exact. | Aktivasi exact movement prerequisite dan integration production. | Ikut owner/exact-money lane; opname tidak memutuskan sendiri. |
| XG-1 | Apakah refund-generated restock/reversal saat item+location active opname blocked, recorded as interim domain-linked adjustment, atau owner exception lain. | Bukan blocking opname V1 selama refund belum ada; blocking refund lane. | Sebelum diputus: refund/restock overlap fail-closed. Opname tetap mem-block standalone adjust/reversal. |
| XG-2 | Apakah policy engine tetap amount-only atau owner menyetujui extension `quantity_scaled`/`line_count`. | Quantity/count threshold metrics. | V1 amount-only; jangan menambah metric diam-diam. |
| OP-G13 | Apakah helper one-click full-location/all-master-items future boleh diaktifkan. | Bukan blocking V1; blocking helper future. | Count sheet canonical explicit item list. Helper future harus materialize explicit lines. |

### 3.2 Exact movement handoff readiness

Implementation runtime Task 4 ke atas hanya boleh dimulai bila exact-money/inventory handoff menyediakan minimal kontrak berikut pada baseline integrasi:

1. Movement quantity canonical tersedia sebagai exact signed scale-6 integer. Nama logical yang dipakai plan ini: `movements.qty_scaled INTEGER` dan movement stock read model exact equivalent. Bila exact-money lane memilih nama lain, orchestrator harus menulis mapping final sebelum implementation; lane tidak boleh menebak.
2. Movement cost canonical tersedia sebagai `movements.unit_cost_minor INTEGER` untuk movement yang valued; `NULL` berarti unvalued. Money scale 2.
3. `movement_stock` atau replacement view/read model menghitung integer exact per item/location tanpa floating SUM.
4. Immutable movement ids, refs, reversal links, timestamps, actor/device evidence, direction/sign semantics, indexes, dan triggers sudah preserved oleh migration exact.
5. Ada exact movement write seam yang dapat dipakai opname tanpa membangun writer paralel. Contract minimum:
   ```ts
   export interface ExactMovementInsertInput {
     type: 'adjust' | 'reversal';
     itemId: number;
     qty: Quantity;
     fromLoc: number | null;
     toLoc: number | null;
     refId: string;
     deviceId: string;
     idempotencyKey: string;
     actorId: string;
     unitCost: MoneyMinor;
     reversalOf?: number;
     note?: string;
   }
   export function insertExactMovement(db: DatabaseSync, input: ExactMovementInsertInput): number;
   ```
   Bila exact-money lane menyediakan fungsi equivalent dengan nama berbeda, adaptasi hanya di seam terdokumentasi. Bila belum ada, opname lane stop; jangan memakai `insertMovement` float legacy.
6. Moving-average cost exact tersedia atau dapat diimplementasikan opname di atas exact movement rows tanpa legacy floats. Contract opname:
   ```ts
   export type InventoryCostSnapshot =
     | { state: 'valued'; unitCost: MoneyMinor }
     | { state: 'unavailable' };
   export function readMovingAverageCostSnapshot(db: DatabaseSync, itemId: number): InventoryCostSnapshot;
   ```
7. Posting rule slots `inventory.asset` dan `inventory.adjustment` aktif/valid pada fixture integration. Missing/inactive mapping hard-fails posting.
8. Tidak ada schema/runtime lane lain yang sedang menyentuh `src/db/schema.ts`, posting service, permission registry, approval validators, atau journal seam.

### 3.3 Stop conditions khusus lane opname

Lane implementation harus stop dan eskalasi, bukan improvisasi, bila:

1. owner gate blocking belum tertulis;
2. exact movement canonical belum tersedia tetapi count/posting diminta;
3. batch/expiry muncul di schema/baseline;
4. migration number collision atau lane schema lain aktif;
5. cost canonical unavailable tetapi requirement meminta fallback harga jual/nol/input bebas;
6. `inventory.adjustment`/`inventory.asset` mapping hilang/inactive;
7. policy approval masih memakai legacy scale ambiguous atau evaluator tidak exact-safe;
8. attachment/import/batch repair diminta sebagai “small addition”;
9. test menunjukkan float/epsilon/JS number menjadi authority untuk qty/money exact baru;
10. refund/restock overlap active opname muncul sebelum XG-1.

## 4. Dependency graph

```text
ADR 0014 accepted control floor
  │
  ▼
Owner/orchestrator gate freeze (SH-0) + exact movement handoff readiness (SH-1)
+ shared test fixture/harness contract (SH-2 dari sequencing plan: fixture exact
quantity/cost/journal/approval yang dipakai konsisten oleh opname dan refund lane)
  │
  ▼
T1 schema foundation lane-local + permission/action validators, posting disabled
  │
  ├─► T2 exact domain primitives, canonical mutation idempotency, document numbers
  │     │
  │     ├─► T3 session lifecycle backend: draft/lines/activate/cancel
  │     │     │
  │     │     └─► T4 count entry + highwater/book qty/count snapshot cost
  │     │           │
  │     │           └─► T5 review/recount/interim scan/conflict scan/review hash
  │     │                 │
  │     │                 └─► T6 opname session HTTP API + redaction/CSRF/location
  │     │                       │
  │     │                       └─► T7 posting opname backend end-to-end
  │     │                             │
  │     │                             ├─► T8 opname posting API/approval flow integration
  │     │                             │
  │     │                             ├─► T9 manual stock correction backend + API
  │     │                             │     │
  │     │                             │     └─► T10 adjustment reversal + active-opname guards
  │     │                             │
  │     │                             └─► T11 adjustment read models/reporting/anti-fraud projection
  │     │                                   │
  │     │                                   └─► T12 opname UI create/count/review/approve/post
  │     │                                         │
  │     │                                         └─► T13 adjustment/report UI + kartu stok drilldown
  │     │                                               │
  │     │                                               └─► T14 final acceptance matrix + browser evidence + verify hardening
```

Catatan dependency penting:

- T1-T3 dapat menyiapkan schema/domain exact-native, tetapi tidak boleh mengaktifkan count/posting bila exact movement handoff belum tersedia. Dalam execution serial normal, handoff seharusnya sudah selesai sebelum lane ini mulai.
- T7/T9/T10 adalah financial/inventory write paths dan harus serial penuh.
- T6 hanya session/count/review API; posting endpoint tidak aktif sebelum T7/T8.
- UI dibangun setelah API/states nyata; tidak memakai fixture khayalan.
- T14 bukan feature baru; ia membuktikan acceptance criteria spec §21 end-to-end.

## 5. Provisional migration numbering

> **WARNING — lane-local/non-final:** current baseline branch ini schema v14. Nomor berikut hanya dependency ordering di branch implementation opname. Orchestrator wajib memeriksa `main` saat integration dan renumber. Bila exact-money memakai v15+ untuk movement rebuild, semua referensi opname bergeser. Lane tidak boleh merge/push/deploy dengan asumsi nomor ini final.

| Lane-local label | Owner lane | Isi konseptual | Serial dependency | Status |
|---|---|---|---|---|
| `v15-opname-session` | stock-opname | `stock_opname_sessions`, `stock_opname_lines`, `stock_opname_count_observations`, `stock_opname_interim_movements`, immutable/state triggers, indexes, one-active partial unique index | exact movement contract stabil atau minimal tidak bergerak; orchestrator schema lock | Planned, non-final |
| `v16-opname-adjustment` | stock-opname | `inventory_adjustments`, `inventory_adjustment_reversals`, `inventory_document_sequences`, immutable triggers, indexes/constraints posting | `v15-opname-session` + exact journal/movement seam siap | Planned, non-final |
| integration fixup vNext | orchestrator/integration-only | hanya bila final renumber/adapter exact movement memaksa compatibility migration | setelah integrasi aktual | Reserved, non-final |

### 5.1 Isi exact migration session lane-local

`src/db/stock-opname-migration.ts` harus memuat migration atomic additive yang:

1. Membuat `stock_opname_sessions` sesuai spec §16.1, dengan status/count-mode CHECK, `version`, initial highwater, review hash, posting idempotency key, actor/device/timestamps.
2. Membuat partial unique index one-active-per-location pada `(location_id)` untuk status `draft,counting,in_review,approved`.
3. Membuat `stock_opname_lines` sesuai spec §16.2, termasuk unique `(session_id,item_id)` dan `(session_id,line_no)`, state CHECK, unit snapshot, final variance/cost/amount exact integer, reason enum, dan review note.
4. Membuat `stock_opname_count_observations` sesuai spec §16.3, termasuk quantity/book scaled integer, highwater, valuation state/cost, actor evidence, idempotency key unique, payload hash, immutable triggers, unique `(line_id,attempt_no)`.
5. Membuat `stock_opname_interim_movements` sesuai spec §16.4.
6. Tidak membuat kolom batch, expiry, attachment id, blob hash, import batch, photo, atau placeholder future lain.
7. Tidak memakai `REAL` baru untuk qty/money/percent.
8. Migration berjalan dalam transaction migration existing; failure tidak setengah terapan dan `PRAGMA user_version` tidak maju.

### 5.2 Isi exact migration adjustment lane-local

Migration kedua harus:

1. Membuat `inventory_adjustments` sesuai spec §16.5, termasuk first-class document no, source kind, opname line link, exact qty/cost/amount, reason/note, movement id unique, journal state/id, approval id, actor evidence, idempotency/payload hash, immutable triggers.
2. Membuat `inventory_adjustment_reversals` sesuai spec §16.6, termasuk exactly-one reversal per adjustment dan immutable triggers.
3. Membuat `inventory_document_sequences` sesuai spec §16.7 untuk `OPN`/`ADJ`.
4. Menjaga foreign keys valid terhadap `movements`, `accounting_journal_entries`, `approvals`, `items`, dan `locations` yang ada di baseline integrasi.
5. Tidak mengedit migration yang sudah merged dan tidak melakukan backfill reason untuk legacy adjustment.

## 6. Integration boundaries

### 6.1 Exact quantity dan canonical mutation idempotency

- Parser count memakai decimal-string grammar ketat: unsigned canonical decimal, maksimal 6 fractional digits, `0` valid, negative ditolak.
- Parser manual correction memakai signed non-zero decimal, maksimal 6 fractional digits, negative-zero ditolak.
- `serializeExactValue` dipakai sebelum exact values masuk canonical JSON/audit/idempotency/result JSON. Jangan memasukkan object bigint mentah.
- Count `payload_hash` memakai `canonicalPayloadHash` dari `src/lib/canonical-json.ts` atas canonical JSON object dengan quantity/money sudah string.
- Opname membangun `src/opname/idempotency.ts` yang memakai `canonicalJson`/`canonicalPayloadHash` dan table `posting_requests` existing hanya sebagai storage envelope untuk key baru dengan prefix `opname:v1:`/`inventory-adjustment:v1:`. Ini menghindari perubahan hash legacy `executePosting` yang dapat mem-break replay lama, sekaligus memenuhi approval-grade canonicalization untuk key baru.
- Mutation lifecycle tanpa client key memakai internal deterministic transition key yang mengikat `{action,sessionId,expectedSessionVersion,actorUserId,payloadHash}`. Transition yang sudah committed replay sebagai hasil committed; payload berbeda conflict. Count/create/post/manual/reversal memakai client idempotency key exact.

### 6.2 Movement, stock truth, valuation

- Quantity/availability strictly per-location. Cost basis moving-average company-wide per item sesuai ADR 0012.
- Book qty dihitung dalam write transaction yang sama dengan `MAX(movements.id)` highwater; tidak boleh read highwater dan stock di transaction terpisah.
- Variance pinned pada observation; movement interim tidak menghitung ulang variance.
- Moving-average exact harus mereproduksi semantics current `averageCost`: semua movement valued ikut dalam numerator/denominator signed exact; stock company-wide yang unvalued membuat cost unavailable. Pembulatan ke minor hanya di boundary unit cost/amount line dan half-up eksplisit.
- `count_snapshot_cost` disimpan pada observation saat count submission. Bila cost unavailable, line tidak dapat approved/posted; reviewer exclude/recount/resolve lewat jalur sah.
- Positive opname tidak memakai input cost bebas. Positive manual correction tetap memakai explicit cost karena doctrine adjustment existing.

### 6.3 Accounting dan journal

- Opname tidak menulis journal tables langsung. Semua posting lewat `postBusinessDocument` atau exact seam yang memanggilnya.
- Tambahkan exact seam di `src/accounting/inventory-posting.ts`, bukan membangun engine paralel:
  ```ts
  export type ExactAdjustmentJournalResult =
    | { journalState: 'posted'; journal: PostedJournalResult }
    | { journalState: 'not_required_zero_value'; journal: null };
  export function postExactAdjustmentInventoryJournal(db: DatabaseSync, input: {
    itemId: number; locationId: number; qty: Quantity; unitCost: MoneyMinor; amountMinor: MoneyMinor;
    adjustmentId: string; documentNo: string; movementId: number; idempotencyKey: string; actorContext: ActorContext;
  }): ExactAdjustmentJournalResult;
  ```
- Zero amount tidak memanggil journal service dan tidak membuat journal palsu; hasilnya `not_required_zero_value`. Amount non-zero wajib `posted` dan `journal.id` disimpan.
- Negative adjustment: Dr `inventory.adjustment` / Cr `inventory.asset`; positive: Dr `inventory.asset` / Cr `inventory.adjustment`. Reversal memakai inverse inventory-only doctrine dan cost original.
- `documentDate` server saat posting; count timestamp bukan accounting backdate.
- `sourceLineId`/dimensions memakai adjustment document id/document no, itemId, locationId. Reason tidak mengubah account slot V1.

### 6.4 Approval, policy, permission, audit

- Action types baru: `inventory.opname.post`, `inventory.adjustment.create`, `inventory.adjustment.reverse`.
- Tambahkan canonical payload validators di `src/identity/approvals.ts` untuk ketiga action type itu. Payload exact mengikuti spec §11.2 dan interface task terkait.
- Tambahkan permission keys operational dan decision keys di `src/identity/permission-registry.ts`; semua operational keys location-required; write/review/post/reversal remoteRestricted; tidak ada penambahan PIN allowlist.
- Tambahkan/ekspos exact policy evaluator:
  ```ts
  export interface ExactActionPolicyContext extends Omit<ActionPolicyContext, 'amountMinor'> {
    amountMinor?: bigint;
  }
  export function evaluateActionPolicyExact(
    db: DatabaseSync,
    actor: ActorContext,
    actionType: string,
    context?: ExactActionPolicyContext,
  ): ActionPolicyDecision;
  ```
  Legacy `evaluateActionPolicy` tetap compatibility wrapper; implementasi internal membandingkan bigint/string exact, tidak saturasi.
- Approval preflight selalu di luar transaction business, consume di dalam transaction posting. Preflight overwrite fail-closed sesuai ADR 0012.
- Approval payload compact untuk opname: `reviewPayloadHash` mengikat line detail; approval UI menampilkan summary + link session, bukan full line array.
- Audit actions memakai nama spec §15.2. Payload ringkas dan bounded; denial sensitive memakai authenticated denial audit existing bila sesuai doctrine.

### 6.5 Refund/return dan future lanes

- Opname guard standalone adjust/reversal harus cukup generik agar refund lane dapat menggunakannya, tetapi opname tidak mengimplementasikan refund exception semantics.
- Sebelum XG-1, refund-generated restock/reversal yang menyentuh active opname harus fail-closed. Opname tidak membuat domain-linked interim adjustment untuk refund.
- Jangan menambahkan attachment/blob/import placeholder untuk future lane.

## 7. Serial versus paralel

### Wajib serial

1. Migration SQLite/schema dan migration numbering.
2. Exact movement/accounting/posting seam changes.
3. Permission registry/PIN/remote/location matrix dan approval validators/policy evaluator.
4. Session/count/review/posting/manual correction/reversal write paths.
5. Generic adjustment/reversal guard.
6. Final verification, browser evidence, dan integration report.
7. Satu writing implementation subagent per task bila owner mengizinkan subagent.

### Boleh paralel sebagai read-only/non-runtime work

- Adversarial review plan, test-vector review, security/permission matrix review.
- Browser QA scenario draft yang tidak mengubah production schema/runtime.
- UI copy/flow review berdasarkan spec tanpa implementasi runtime.
- Refund planning docs yang tidak menyentuh shared schema/runtime.

### Tidak boleh paralel meskipun terlihat independen

- Migration opname bersamaan dengan exact-money/refund/receivables migration lane.
- Opname posting write path bersamaan dengan refund financial write implementation.
- Perubahan `postReversal`/generic reversal guard bersamaan dengan refund reversal work tanpa orchestrator lock.
- Permission registry atau approval validator edits oleh dua implementation lane sekaligus.

## 8. Task breakdown

Setiap task menggunakan TDD red-green-refactor: tulis failing test focused dulu, implement minimal, refactor, jalankan focused test lalu `npm run verify`, commit kecil. Tidak ada task yang boleh dianggap selesai bila permission/atomicity/exactness hanya diuji lewat mock yang menyembunyikan server-side truth.

### Task 1 — Schema foundation lane-local, permission keys, approval validators, posting disabled

**Files:**
- Create: `src/db/stock-opname-migration.ts`
- Modify: `src/db/schema.ts`
- Modify: `src/identity/permission-registry.ts`
- Modify: `src/identity/approvals.ts`
- Test: `tests/stock-opname-schema.test.ts`, `tests/stock-opname-permission-registry.test.ts`, `tests/stock-opname-approval-payloads.test.ts`

**Dependencies:** owner/orchestrator gate freeze untuk OP-G11, OP-G12, OP-G14, XG-3/OP-G8, XG-4; orchestrator schema lock. Exact movement production migration tidak harus selesai untuk schema additive, tetapi kontraknya tidak boleh sedang berubah.

**Interfaces:**
- Consumes: existing `SCHEMA_VERSION`, migration chaining di `src/db/schema.ts`, `PERMISSION_DEFINITIONS`, `PIN_SESSION_ALLOWED_KEYS`, `LOCATION_REQUIRED_PERMISSION_KEYS`, canonical validator pattern di `src/identity/approvals.ts`.
- Produces:
  ```ts
  export const MIGRATION_0015 = `...`; // lane-local label; rename/renumber saat integrasi
  export const MIGRATION_0016 = `...`; // lane-local label; rename/renumber saat integrasi
  ```
  Permission keys active/reserved sesuai registry pattern:
  `inventory.opname.read/create/count/review/cancel/post`, `inventory.adjustment.read`, decision keys `approval.decide.inventory.opname.post`, `approval.decide.inventory.adjustment.create`, `approval.decide.inventory.adjustment.reverse`.
  Approval validators:
  `inventory.opname.post`, `inventory.adjustment.create`, `inventory.adjustment.reverse`.

**Acceptance criteria:**
- [ ] Migration session/adjustment additive memuat semua tabel, CHECK, FK, indexes, partial unique one-active, immutable triggers dari §5.1/§5.2.
- [ ] Tidak ada `REAL` baru untuk qty/money/percent; test static scan migration membuktikan.
- [ ] Tidak ada kolom batch/expiry/attachment/import/photo placeholder.
- [ ] Upgrade dari schema v14 lane baseline ke lane-local v15/v16 clean dalam transaction; failure fixture tidak menaikkan `user_version` dan tidak meninggalkan partial objects.
- [ ] Permission registry validation pass; semua operational keys location-required; remoteRestricted mengikuti spec; PIN allowlist tidak berubah.
- [ ] Role seed tidak memberi cashier opname keys; admin tidak default decide approval posting/reversal/cost; owner topology existing tidak dilemahkan.
- [ ] Approval canonical validators menolak unknown/missing keys, malformed qty/money string, wrong actionType, malformed hash, negative amount, dan payload over-breadth.
- [ ] Posting endpoints/services belum ada atau hard-disabled; migration schema saja tidak memberi capability posting apa pun.

**Negative tests required:**
- [ ] Unauthorized actor tidak memperoleh effective permission untuk opname keys hanya karena schema ada.
- [ ] PIN session tidak dapat memakai opname/adjustment write keys.
- [ ] Cross-location permission fixture menolak effective access untuk location yang tidak scope actor.
- [ ] Approval payload mismatch ditolak: salah satu field qty/cost/reason/hash/sessionVersion berubah.
- [ ] Double migration/rehearsal tidak membuat duplicate sequence/table/index.

**Verification:**
- [ ] `node --test tests/stock-opname-schema.test.ts tests/stock-opname-permission-registry.test.ts tests/stock-opname-approval-payloads.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing schema tests untuk table/check/index/trigger/no-new-REAL/no-placeholder.
- [ ] Tulis failing permission registry dan approval payload validator tests.
- [ ] Implement migration lane-local dan registry/validator minimal.
- [ ] Jalankan focused tests sampai hijau, lalu full verify.
- [ ] Commit schema/registry/validator foundation terpisah sebelum domain code.

### Task 2 — Exact domain primitives, canonical mutation idempotency, document numbers

**Files:**
- Create: `src/opname/types.ts`, `src/opname/exact.ts`, `src/opname/idempotency.ts`, `src/opname/document-numbers.ts`, `src/opname/errors.ts`
- Test: `tests/opname-exact.test.ts`, `tests/opname-idempotency.test.ts`, `tests/opname-document-numbers.test.ts`

**Dependencies:** Task 1.

**Interfaces:**
- Consumes: `Quantity`, `MoneyMinor`, `parseQuantityString`, `quantityFromUnits`, `serializeExactValue`, `multiplyMoneyMinorByQuantity` dari `src/lib/exact-values.ts`; `canonicalJson`, `canonicalPayloadHash` dari `src/lib/canonical-json.ts`; `transacted` dari `src/posting.ts` hanya untuk transaction nesting, bukan legacy idempotency hash.
- Produces:
  ```ts
  export const OPNAME_REASON_CODES = ['rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya'] as const;
  export type OpnameReasonCode = typeof OPNAME_REASON_CODES[number];
  export type OpnameSessionStatus = 'draft'|'counting'|'in_review'|'approved'|'posted'|'cancelled';
  export type OpnameCountMode = 'blind'|'visible';
  export function parseOpnameCountQuantity(input: unknown): Quantity;
  export function parseSignedAdjustmentQuantity(input: unknown): Quantity;
  export function adjustmentAmountMinor(qty: Quantity, unitCost: MoneyMinor): MoneyMinor;
  export function executeCanonicalMutation<T>(db: DatabaseSync, key: string, payload: unknown, write: () => T): T;
  export function classifyCanonicalMutation(db: DatabaseSync, key: string, payload: unknown): 'absent'|'replay'|'conflict';
  export function allocateInventoryDocumentNumber(db: DatabaseSync, input: { kind: 'OPN'|'ADJ'; locationId: number; domainId: string }): string;
  export class OpnameDomainError extends Error { readonly code: string; readonly details?: Record<string, unknown> }
  ```

**Acceptance criteria:**
- [ ] Count grammar exact: `0`, `1`, `0.000001` valid; 7 fractional digits, negative, exponent, plus, thousands, whitespace-padded, malformed leading zero, raw number/object ditolak.
- [ ] Signed manual qty grammar exact: negative/positive non-zero valid; zero/negative-zero/malformed ditolak.
- [ ] Scaling goldens: `1→1000000`, `2.5→2500000`; repeated accumulation tidak drift; serialization canonical trailing zeros stabil.
- [ ] Amount calculation memakai exact multiplication half-up dan absolute variance; negative qty tidak menghasilkan amount negative.
- [ ] Canonical mutation envelope: same key+same canonical payload replay cached result; same key+different payload conflict; result JSON tidak mengandung bigint mentah.
- [ ] Lifecycle transition internal keys memakai prefix namespace dan payload hash approval-grade canonical JSON; tidak mengubah semantics/hash row legacy `executePosting`.
- [ ] Document number memakai sequence table dalam transaction yang sama, format `KIND/YYYYMMDD/locationCode/000001/16hex`, rollback tidak meninggalkan sequence untuk failed posting, suffix UUID collision-resistant.
- [ ] Reason enum helper menolak unknown reason; `lainnya` memerlukan note spesifik non-empty yang bukan whitespace dan bukan hanya label reason.

**Negative tests required:**
- [ ] Raw JSON number untuk qty/money ditolak pada parser boundary.
- [ ] Key sama payload berbeda menghasilkan `idempotency_key_conflict` domain error.
- [ ] Crash/failure sebelum commit tidak meninggalkan row `posting_requests` atau document sequence effect.
- [ ] Dua concurrent allocation document number dalam child-process simulation tidak collision.
- [ ] Canonical equivalent spelling menghasilkan hash sama; materially different value menghasilkan hash berbeda.

**Verification:**
- [ ] `node --test tests/opname-exact.test.ts tests/opname-idempotency.test.ts tests/opname-document-numbers.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis golden parser/arithmetic/hash/idempotency/document-number tests dulu.
- [ ] Implement pure exact helpers tanpa dependency UI/HTTP.
- [ ] Implement mutation envelope di atas `posting_requests` dengan canonical hash baru dan prefix key baru.
- [ ] Implement document sequence allocator memakai helper location code existing atau mengekstraknya tanpa duplikasi regex.
- [ ] Jalankan focused tests dan full verify, lalu commit.

### Task 3 — Session lifecycle backend: create draft, add lines, activate, cancel

**Files:**
- Create: `src/opname/session-service.ts`, `src/opname/session-store.ts`
- Test: `tests/opname-session-lifecycle.test.ts`, `tests/opname-session-concurrency.test.ts`

**Dependencies:** Tasks 1-2; exact movement handoff tidak harus aktif untuk create draft, tetapi `initial_movement_highwater_id` harus dibaca dari canonical movement table yang ada pada baseline execution. Bila exact movement belum ada, service compile/test hanya boleh memakai fixture schema target dan endpoint tetap disabled.

**Interfaces:**
- Consumes: `ActorContext` dari `src/identity/types.ts`; `requireCapability` dari `src/identity/authorization.ts`; `writeAuditEvent`; primitives Task 2.
- Produces:
  ```ts
  export interface OpnameSessionDto {
    id: string; documentNo: string; locationId: number; status: OpnameSessionStatus;
    countMode: OpnameCountMode; version: number; initialMovementHighwaterId: number;
    createdAt: string; updatedAt: string; postedAt: string | null; cancelledAt: string | null;
  }
  export function createOpnameSession(db: DatabaseSync, actor: ActorContext, input: {
    locationId: number; countMode: OpnameCountMode; itemIds: readonly number[]; idempotencyKey: string;
  }): OpnameSessionDto;
  export function addOpnameLines(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; itemIds: readonly number[]; expectedSessionVersion: number;
  }): OpnameSessionDto;
  export function activateOpnameSession(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; expectedSessionVersion: number;
  }): OpnameSessionDto;
  export function cancelOpnameSession(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; expectedSessionVersion: number; reason: string;
  }): OpnameSessionDto;
  ```

**Acceptance criteria:**
- [ ] Create draft atomically membuat session + explicit lines + `OPN` document number + initial highwater + audit; minimal satu item.
- [ ] Duplicate item ids dinormalisasi/ditolak deterministic; item harus exists; unit snapshot diambil dari `items.unit` saat line dibuat.
- [ ] Partial unique index/service race membuat exactly one active session per location.
- [ ] Add lines hanya `draft`, CAS version/session status; duplicate `(session,item)` conflict truthful.
- [ ] Activate hanya `draft→counting` bila minimal satu active line; count mode immutable sesudahnya.
- [ ] Cancel legal dari `draft/counting/in_review/approved` dengan reason non-empty; terminal di `posted/cancelled`; tidak membuat movement/journal.
- [ ] Semua state transition CAS `UPDATE ... WHERE id=? AND version=? AND status=?`; stale version error `opname_stale_version`.
- [ ] Audit events created/activated/cancelled/commit dalam transaction sama.
- [ ] Lifecycle mutations tanpa client key memakai internal canonical mutation key sehingga retry exact tidak double effect.

**Negative tests required:**
- [ ] Actor tanpa `inventory.opname.create` tidak dapat create/add/activate; actor tanpa `inventory.opname.cancel` tidak dapat cancel.
- [ ] Actor cross-location/device-bound mismatch menerima denial/non-enumerating domain error.
- [ ] Dua child process activate/create session di location sama → exactly one success, satu conflict.
- [ ] Stale `expectedSessionVersion` ditolak pada add/activate/cancel.
- [ ] Cancel dari `posted`/`cancelled` ditolak; add setelah `counting` ditolak.
- [ ] Session luar location scope tidak dapat ditemukan/detail oleh actor tidak berhak.

**Verification:**
- [ ] `node --test tests/opname-session-lifecycle.test.ts tests/opname-session-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing lifecycle transition matrix dan race/idempotency tests.
- [ ] Implement store mapping row→DTO dengan integer-safe reads.
- [ ] Implement service transacted per operation, permission/location enforcement, audit, CAS.
- [ ] Jalankan race tests child process nyata, focused tests, full verify.
- [ ] Commit lifecycle backend.

### Task 4 — Count entry, highwater/book qty snapshot, count valuation snapshot

**Files:**
- Create: `src/opname/count-service.ts`, `src/opname/stock-snapshot.ts`, `src/opname/valuation.ts`
- Test: `tests/opname-count-entry.test.ts`, `tests/opname-count-concurrency.test.ts`, `tests/opname-valuation.test.ts`

**Dependencies:** Tasks 1-3 plus exact movement handoff §3.2 aktual. Bila handoff belum ada, stop; jangan implement terhadap `REAL` legacy.

**Interfaces:**
- Consumes: `readMovingAverageCostSnapshot` exact seam, `Quantity`/`MoneyMinor` helpers, `executeCanonicalMutation`, session store.
- Produces:
  ```ts
  export interface OpnameCountObservationDto {
    id: string; lineId: string; attemptNo: number; countedQty: string; bookQty: string;
    movementHighwaterId: number; valuationUnitCostMinor: string | null;
    valuationState: 'valued'|'unavailable'; actorUserId: string; countedAt: string; note: string | null;
  }
  export function submitOpnameCount(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; lineId: string; countedQty: string; note?: string; idempotencyKey: string;
  }): OpnameCountObservationDto;
  export function readBookQuantityAtHighwater(db: DatabaseSync, input: {
    itemId: number; locationId: number; movementHighwaterId: number;
  }): Quantity;
  export function readMovingAverageCostSnapshot(db: DatabaseSync, itemId: number): InventoryCostSnapshot;
  ```

**Acceptance criteria:**
- [ ] Count submission hanya untuk session `counting`, line milik session, line tidak `excluded`, actor punya `inventory.opname.count` location scope.
- [ ] Dalam satu `BEGIN IMMEDIATE`: re-read session/line/version state, ambil `COALESCE(MAX(movements.id),0)`, hitung book qty exact sampai highwater, hitung count snapshot cost, insert observation, audit.
- [ ] Database tanpa movement memakai highwater sentinel `0` dan book qty `0`.
- [ ] Zero count valid dan distinct dari missing count.
- [ ] Count nol/kecil/fraksional exact; tidak ada float drift pada repeated accumulation fixtures.
- [ ] Attempt number monotonically increasing per line; recount attempt baru tidak edit/delete observation lama; trigger immutability terbukti.
- [ ] Idempotency same key+payload replay observation sama; same key+payload berbeda conflict.
- [ ] Note max 500, opsional, tidak menerima photo/file/imageBase64/PII-base64-like payload keys.
- [ ] Cost unavailable disimpan `valuation_state='unavailable'` dengan cost NULL; tidak fallback nol/harga jual.
- [ ] Count submission tidak membuat movement/journal/adjustment.

**Negative tests required:**
- [ ] Actor unauthorized atau cross-location ditolak server-side.
- [ ] Count pada session `draft/in_review/approved/posted/cancelled` ditolak kecuali recount flow yang legal mengembalikan line ke `counting`.
- [ ] Line dari session lain atau location lain non-enumerating/conflict sesuai contract.
- [ ] Two child process submit same key+payload → one row/replay; different payload → conflict.
- [ ] Stale session state/version atau line state invalid menghasilkan `opname_invalid_state`/`opname_stale_version` truthful.
- [ ] Blind actor tidak menerima book/variance/cost di DTO yang nanti dipakai API; domain DTO lengkap hanya internal/reviewer.

**Verification:**
- [ ] `node --test tests/opname-count-entry.test.ts tests/opname-count-concurrency.test.ts tests/opname-valuation.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing exact highwater/book qty dan valuation golden fixtures.
- [ ] Implement stock snapshot query exact mengikuti spec SQL semantics, disesuaikan exact columns final.
- [ ] Implement moving-average exact company-wide; fail-closed unvalued/corrupt data.
- [ ] Implement count service transaction/idempotency/audit.
- [ ] Jalankan focused + concurrency tests, full verify, commit.

### Task 5 — Submit review, recount decision, accept/exclude, interim scan, conflict scan, review payload hash

**Files:**
- Create: `src/opname/review-service.ts`, `src/opname/review-hash.ts`, `src/opname/conflicts.ts`
- Test: `tests/opname-review.test.ts`, `tests/opname-review-hash.test.ts`, `tests/opname-conflict-scan.test.ts`

**Dependencies:** Tasks 1-4; OP-G12 dan OP-G3 exception procedure jika enforcement same-actor dinyalakan.

**Interfaces:**
- Consumes: session/count stores, `canonicalPayloadHash`, `OpnameReasonCode`, conflict scan helpers.
- Produces:
  ```ts
  export interface OpnameReviewLineDto {
    lineId: string; lineNo: number; itemId: number; state: string; acceptedObservationId: string | null;
    countedQty: string | null; bookQty: string | null; varianceQty: string | null;
    unitCostMinor: string | null; varianceAmountMinor: string | null; reasonCode: OpnameReasonCode | null;
    sameActorRecount: boolean; interimMovementSummary: Record<string, number>;
  }
  export function submitOpnameReview(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; expectedSessionVersion: number;
  }): { session: OpnameSessionDto; lines: OpnameReviewLineDto[] };
  export function requestOpnameRecount(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; lineId: string; reason: string; expectedSessionVersion: number;
  }): OpnameReviewLineDto;
  export function decideOpnameLine(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; lineId: string; decision: 'accept'|'exclude'; observationId?: string;
    reasonCode?: OpnameReasonCode; note?: string; expectedSessionVersion: number;
  }): OpnameReviewLineDto;
  export function approveOpnameReview(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; expectedSessionVersion: number;
  }): { session: OpnameSessionDto; reviewPayloadHash: string };
  export function computeReviewPayloadHash(db: DatabaseSync, sessionId: string): string;
  export function scanOpnameInterimMovements(db: DatabaseSync, input: {
    sessionId: string; phase: 'review'|'posting';
  }): Array<{ lineId: string; movementIds: number[]; conflictTypes: string[] }>;
  ```

**Acceptance criteria:**
- [ ] Submit review hanya `counting→in_review` bila setiap active non-excluded line punya ≥1 observation; incomplete menghasilkan `opname_incomplete_count`.
- [ ] Recount request hanya `in_review`, reason non-empty, session kembali `counting`, hanya line `recount_requested` yang dapat menerima attempt baru.
- [ ] Observation lama immutable; reviewer memilih exactly one accepted observation per included line.
- [ ] `sameActorRecount` derived deterministic dari actor accepted observation vs actor observation sebelumnya; tidak disembunyikan.
- [ ] Approve review gagal bila line incomplete, valuation unavailable, reason missing pada variance non-zero, atau conflict movement terlarang ditemukan.
- [ ] OP-G12 enforcement same/different actor sesuai owner decision exact; bila exception diizinkan evidence actor tetap terlihat.
- [ ] Interim scan menyimpan insert-only rows untuk sale/purchase/transfer/adjust/reversal setelah highwater, phase `review`; transfer rows tidak digabung/dihapus.
- [ ] Adjust/reversal unexpected untuk item+location active membuat fail-closed `opname_movement_conflict`; sale/purchase/transfer hanya evidence.
- [ ] Review payload hash exact dari sorted included lines, quantity/money strings, cost, reason, accepted observation, movement highwater; berubah bila satu field berubah; stabil untuk session besar; tidak menyalin full line array ke approval payload.
- [ ] Transition `in_review→approved` freeze review state, menyimpan hash, tidak membuat movement/journal.

**Negative tests required:**
- [ ] Actor tanpa `inventory.opname.review` tidak dapat recount/decision/approve.
- [ ] Cross-location actor ditolak/non-enumerating.
- [ ] Stale expected version ditolak pada recount/decision/submit/approve.
- [ ] Accept observation dari line lain/attempt lama invalid ditolak.
- [ ] Double submit review/approve replay atau conflict truthful tanpa duplicate state effects.
- [ ] Cost/variance tidak bocor pada DTO untuk actor tanpa `inventory.cost.read` ketika read mapper digunakan.

**Verification:**
- [ ] `node --test tests/opname-review.test.ts tests/opname-review-hash.test.ts tests/opname-conflict-scan.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing review lifecycle/hash golden/conflict fixtures.
- [ ] Implement review hash builder canonical exact.
- [ ] Implement interim scan insert-only dan conflict classifier.
- [ ] Implement service transitions, decisions, recount, approve freeze, audit.
- [ ] Jalankan focused tests dan full verify, commit.

### Task 6 — Opname session HTTP API: list/detail/create/lines/activate/count/review/cancel

**Files:**
- Create: `src/server/opname-routes.ts`, `src/client/opname-api.ts` untuk typed contract awal bila dibutuhkan tests client nanti
- Modify: `src/server/http.ts`, `src/server/router.ts` hanya bila registration pattern mengharuskan, `src/identity/permission-registry.ts`
- Test: `tests/opname-api.test.ts`, `tests/opname-api-security.test.ts`, `tests/opname-redaction.test.ts`

**Dependencies:** Tasks 1-5.

**Interfaces:**
- Consumes: service functions Tasks 3-5, route definitions/CSRF/auth/location selector pattern existing.
- Produces routes spec §12 untuk session/count/review/cancel except `/post` yang diaktifkan Task 8:
  `POST /api/opname/sessions`, `GET /api/opname/sessions`, `GET /api/opname/sessions/:id`, `POST /api/opname/sessions/:id/lines`, `POST /api/opname/sessions/:id/activate`, `POST /api/opname/sessions/:id/counts`, `POST /api/opname/sessions/:id/submit-review`, `POST /api/opname/sessions/:id/lines/:lineId/recount`, `POST /api/opname/sessions/:id/lines/:lineId/decision`, `POST /api/opname/sessions/:id/approve-review`, `POST /api/opname/sessions/:id/cancel`.

**Acceptance criteria:**
- [ ] Semua routes masuk `ROUTE_PERMISSIONS`; registry coverage validation 100%.
- [ ] Mutation memakai authenticated JSON + CSRF; body limits existing berlaku; unknown file/photo/blob keys ditolak.
- [ ] List keyset paginated dengan filter `locationId,status,from,to,cursor,limit`; scoped sebelum aggregation dan tidak membocorkan lokasi terlarang.
- [ ] Detail luar location scope menghasilkan non-enumerating `not_found`.
- [ ] Blind response untuk counter tanpa review permission omit keys `bookQty,varianceQty,unitCostMinor,varianceAmountMinor,currentStock` dan aggregates pembocor; bukan sekadar UI hiding.
- [ ] Visible mode menampilkan book qty hanya bila actor juga `inventory.stock.read`; cost/value hanya `inventory.cost.read`.
- [ ] Error taxonomy spec dipetakan konsisten: `opname_invalid_state`, `opname_session_conflict`, `opname_active_session_conflict`, `opname_stale_version`, `opname_incomplete_count`, `opname_count_invalid`, `opname_count_scale_invalid`, `idempotency_key_conflict`, non-enumerating `not_found`; review-stage routes juga memetakan `opname_movement_conflict` dan `opname_cost_unavailable` dengan benar.
- [ ] Permission per-route mengikuti spec §12 persis, termasuk `submit-review` yang menerima `inventory.opname.count` **atau** `inventory.opname.review`.
- [ ] Response exact qty/money selalu string; tidak ada raw JSON number canonical fields.
- [ ] Audit denial sensitive bounded/no secret/no bytes.

**Negative tests required:**
- [ ] Unauthorized request untuk setiap route menghasilkan 403/404 sesuai non-enumeration doctrine.
- [ ] Cross-location detail/list tidak leak count/total/object ids terlarang.
- [ ] Missing/invalid CSRF pada semua mutation ditolak.
- [ ] Stale version pada mutation menghasilkan `opname_stale_version` HTTP 409.
- [ ] Double-submit create/count dengan same idempotency behavior truthful; different payload conflict.
- [ ] PIN session ditolak untuk opname keys; remote write tanpa `remote.admin` ditolak.

**Verification:**
- [ ] `node --test tests/opname-api.test.ts tests/opname-api-security.test.ts tests/opname-redaction.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing API contract/security/redaction tests per route.
- [ ] Implement route module thin: validation input, actor mapping, service invocation, error mapping.
- [ ] Implement server-side response redaction mapper terpisah agar dapat diuji.
- [ ] Daftarkan routes dan permission entries, jalankan coverage tests.
- [ ] Jalankan focused API tests, full verify, commit.

### Task 7 — Opname posting backend end-to-end exact

**Files:**
- Create: `src/opname/posting-service.ts`, `src/opname/posting-policy.ts`
- Modify: `src/accounting/inventory-posting.ts`, `src/identity/authorization.ts`
- Test: `tests/opname-posting.test.ts`, `tests/opname-posting-accounting.test.ts`, `tests/opname-posting-concurrency.test.ts`, `tests/opname-policy-exact.test.ts`

**Dependencies:** Tasks 1-5; exact movement handoff; OP-G14 closed; posting rule fixture active.

**Interfaces:**
- Consumes: exact movement insert seam §3.2, `postBusinessDocument`, `buildAdjustmentJournalLines`, approval validate/consume services, exact policy evaluator, review hash, conflict scan.
- Produces:
  ```ts
  export interface OpnamePostingApprovalPayload {
    actionType: 'inventory.opname.post'; sessionId: string; documentNo: string; locationId: number;
    sessionVersion: number; reviewPayloadHash: string; lineCount: number;
    nonZeroAdjustmentCount: number; totalAbsoluteVarianceMinor: string; reason: string;
  }
  export interface InventoryAdjustmentDto {
    id: string; documentNo: string; sourceKind: 'manual'|'stock_opname'; opnameLineId: string | null;
    itemId: number; locationId: number; qty: string; unitCostMinor: string; amountMinor: string;
    reasonCode: OpnameReasonCode; note: string; movementId: number; journalId: string | null;
    journalState: 'posted'|'not_required_zero_value'; approvalId: string | null; createdAt: string;
  }
  export interface OpnamePostingResult {
    sessionId: string; documentNo: string; status: 'posted'; postedAt: string;
    adjustments: InventoryAdjustmentDto[]; nonZeroAdjustmentCount: number; totalAbsoluteVarianceMinor: string;
  }
  export function buildOpnamePostingApprovalPayload(db: DatabaseSync, input: {
    sessionId: string; reason: string;
  }): OpnamePostingApprovalPayload;
  export function postOpnameSession(db: DatabaseSync, actor: ActorContext, input: {
    sessionId: string; expectedSessionVersion: number; idempotencyKey: string; reason: string;
    approval?: { approvalId: string; code: string };
  }): OpnamePostingResult;
  export class OpnameApprovalRequiredError extends Error { readonly approvalPayload: OpnamePostingApprovalPayload }
  ```

**Acceptance criteria:**
- [ ] Posting hanya dari session `approved`, version cocok, hash frozen cocok, actor punya `inventory.opname.post` location scope.
- [ ] `reviewPayloadHash` direcompute dari rows frozen dan dibandingkan dengan session + approval payload; mismatch fail-closed.
- [ ] Policy evaluation memakai exact bigint total absolute variance. Universal approval mengikuti owner decision OP-G14; tidak ada angka rupiah karangan.
- [ ] Bila approval dibutuhkan dan belum ada, tidak ada write opname; error membawa exact approval payload untuk approval API existing.
- [ ] Bila approval ada: preflight di luar transaction, consume dalam transaction posting tepat bersama business writes.
- [ ] Setiap accepted line variance non-zero menghasilkan exactly one adjustment document + exactly one exact movement direction benar + journal/zero-value state + audit linkage.
- [ ] Variance zero tidak membuat adjustment/movement/journal tetapi tetap evidence count.
- [ ] Positive/negative amount dihitung half-up per line dari `count_snapshot_cost`; explicit free cost tidak ada/ditolak.
- [ ] Missing/inactive mapping, cost mismatch, approval invalid, audit failure, journal failure, conflict movement membuat rollback total; tidak ada partial posted lines.
- [ ] Interim scan phase `posting` disimpan; sale/purchase/transfer evidence tidak mengubah pinned variance; adjust/reversal unexpected fail-closed.
- [ ] Status/lines/session berubah terminal `posted` dalam transaction yang sama; retry exact replay committed result; same key payload berbeda conflict; two processes only one commit.
- [ ] `journal_id` berasal dari `postBusinessDocument` result exact seam, bukan query heuristic. `journal_id=NULL` hanya untuk amount zero + `not_required_zero_value`.

**Negative tests required:**
- [ ] Unauthorized/cross-location actor ditolak meski approval valid.
- [ ] Approval requester self-decide/approver wrong location/expired/revoked/cancelled/wrong code ditolak.
- [ ] Payload mismatch karena line/qty/cost/reason/highwater/sessionVersion berubah ditolak.
- [ ] Double-post same session/key two child processes → one committed result, tidak duplicate movement/journal.
- [ ] Stale session version ditolak; cancel/approved-state mutation setelah freeze tidak dapat menyesuaikan approval lain.
- [ ] Missing/inactive account mapping rollback semua rows dan approval tidak consumed.
- [ ] Preflight overwrite actor kedua membuat consume actor pertama fail-closed sesuai ADR 0012.

**Verification:**
- [ ] `node --test tests/opname-posting.test.ts tests/opname-posting-accounting.test.ts tests/opname-posting-concurrency.test.ts tests/opname-policy-exact.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tambahkan/uji exact policy evaluator bigint sebelum posting service.
- [ ] Tambahkan exact journal seam yang return result/zero-state; jangan mengubah legacy wrapper behavior kecuali refactor aman dengan tests.
- [ ] Tulis failing posting fixtures positive/negative/zero/fractional/cost-unavailable/missing-mapping.
- [ ] Implement posting transaction ordered persis spec §18: classify replay → preflight → transaction re-read/validate/scan/write/consume/status/audit/idempotency.
- [ ] Tulis dan jalankan child-process race/crash rollback tests.
- [ ] Jalankan focused tests dan full verify, commit.

### Task 8 — Opname posting HTTP/approval flow integration

**Files:**
- Modify: `src/server/opname-routes.ts`, `src/server/http.ts`, `src/identity/permission-registry.ts`
- Modify: approval queue/detail client/server mapping hanya bila summary action type baru memerlukan label/formatter
- Test: `tests/opname-post-api.test.ts`, `tests/opname-approval-flow.test.ts`, `tests/opname-post-security.test.ts`

**Dependencies:** Tasks 6-7.

**Interfaces:**
- Consumes: `postOpnameSession`, `buildOpnamePostingApprovalPayload`, approval API existing, `ApiError` pattern.
- Produces route aktif:
  `POST /api/opname/sessions/:id/post` dengan input `{expectedSessionVersion,idempotencyKey,reason,approval?}`.
  Error approval:
  ```ts
  { code: 'approval_required', approvalRequired: true, approvalRequest: { actionType: 'inventory.opname.post', reason: string, payload: OpnamePostingApprovalPayload } }
  ```

**Acceptance criteria:**
- [ ] Route terdaftar permission `inventory.opname.post`, location selector exact, CSRF required, body limits enforced.
- [ ] Approval-required response tidak menulis apapun dan membawa exact payload yang menghasilkan hash sama di approval API.
- [ ] Retry dengan approval id/code memvalidasi actor/session/device/location existing dan consume atomically dengan posting.
- [ ] Rejected/expired/cancelled/revoked approval meninggalkan session tetap `approved` frozen; actor dapat request approval baru untuk payload sama atau cancel session.
- [ ] Replay exact committed tidak divalidasi ulang terhadap policy current sesuai posting doctrine.
- [ ] Approval queue/detail menampilkan summary compact + source link/session document no; tidak membocorkan cost tanpa permission dan tidak menyimpan full line array besar.
- [ ] Error `approval_invalid`, `approval_payload_mismatch`, `opname_movement_conflict`, `opname_cost_unavailable`, `opname_stale_version`, idempotency conflict dipetakan benar.

**Negative tests required:**
- [ ] Unauthorized/cross-location caller tidak dapat post meskipun approval object valid.
- [ ] Wrong approver location/capability ditolak pada decide.
- [ ] Wrong attempts lock, expiry, revoke/cancel fail pada consume.
- [ ] Approval payload satu field berubah mismatch.
- [ ] Double-post/replay/HTTP retry tidak duplicate effect.
- [ ] Remote write tanpa `remote.admin` ditolak.

**Verification:**
- [ ] `node --test tests/opname-post-api.test.ts tests/opname-approval-flow.test.ts tests/opname-post-security.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing HTTP approval matrix dan permission/security tests.
- [ ] Implement route/error mapping thin di atas service.
- [ ] Integrasikan label/summary approval existing tanpa mengubah generic approval lifecycle.
- [ ] Jalankan focused tests, full verify, commit.

### Task 9 — Manual stock correction backend + API

**Files:**
- Create: `src/opname/adjustment-service.ts`, `src/server/inventory-adjustment-routes.ts`
- Modify: `src/server/http.ts`, `src/identity/permission-registry.ts`
- Test: `tests/inventory-adjustment-service.test.ts`, `tests/inventory-adjustment-api.test.ts`, `tests/inventory-adjustment-concurrency.test.ts`

**Dependencies:** Tasks 1-2, 7; OP-G14 closed. Dapat dibangun setelah posting opname seam stabil.

**Interfaces:**
- Consumes: exact movement insert seam, exact adjustment journal seam, exact policy evaluator, approval services, active-opname conflict guard.
- Produces:
  ```ts
  export interface ManualAdjustmentApprovalPayload {
    actionType: 'inventory.adjustment.create'; itemId: number; locationId: number;
    qtyExact: string; unitCostMinor: string; amountMinor: string;
    reasonCode: OpnameReasonCode; note: string;
  }
  export function postManualStockAdjustment(db: DatabaseSync, actor: ActorContext, input: {
    itemId: number; locationId: number; qtyExact: string; reasonCode: OpnameReasonCode; note: string;
    unitCostMinor?: string; idempotencyKey: string; approval?: { approvalId: string; code: string };
  }): InventoryAdjustmentDto;
  export class ManualAdjustmentApprovalRequiredError extends Error { readonly approvalPayload: ManualAdjustmentApprovalPayload }
  ```
  Routes: `POST /api/inventory/adjustments`, `GET /api/inventory/adjustments`, `GET /api/inventory/adjustments/:id`.

**Acceptance criteria:**
- [ ] Manual correction adalah one item/location/document; bukan opname dan tidak memerlukan count sheet.
- [ ] `qtyExact` signed non-zero exact; positive correction wajib explicit `unitCostMinor` valid; negative memakai canonical moving-average cost dan unavailable cost menolak posting.
- [ ] Reason/note validation sama taxonomy; `lainnya` note spesifik.
- [ ] Active opname item+location membuat `opname_active_session_conflict` sebelum write.
- [ ] Policy/approval sesuai owner floor: negative universal approval; positive conservative universal/zero-threshold sesuai OP-G14; base permission tetap `inventory.adjust.create`.
- [ ] Posting atomically membuat adjustment document `ADJ`, movement adjust exact, journal/zero-state, approval consume, audit, idempotency result.
- [ ] Positive zero-cost legitimate hanya bila cost input canonical memang nol; tidak ada journal palsu; `not_required_zero_value` konsisten OP-G7/ADR.
- [ ] Stock availability/negative policy existing tetap berlaku; tidak ada silent negative stock.
- [ ] Read list/detail scoped, keyset paginated, cost/value redacted tanpa `inventory.cost.read`.

**Negative tests required:**
- [ ] Unauthorized/cross-location actor ditolak; detail luar scope non-enumerating.
- [ ] Positive tanpa cost, negative cost unavailable, qty zero/malformed/too many decimals ditolak.
- [ ] Active session overlap blocked; race activation vs manual adjust two child processes exactly one ordering valid.
- [ ] Approval missing/invalid/mismatch/self-decide ditolak; rollback tidak consume approval.
- [ ] Double submit same key/payload replay; different payload conflict; no double posting.

**Verification:**
- [ ] `node --test tests/inventory-adjustment-service.test.ts tests/inventory-adjustment-api.test.ts tests/inventory-adjustment-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing manual correction exact/approval/conflict fixtures.
- [ ] Implement service atomik dan active-opname guard shared.
- [ ] Implement routes thin + error mapping.
- [ ] Jalankan focused/concurrency tests, full verify, commit.

### Task 10 — Adjustment reversal + active-opname guard untuk generic reversal

**Files:**
- Create: `src/opname/reversal-service.ts`
- Modify: `src/server/inventory-adjustment-routes.ts`, `src/posting.ts` hanya untuk guard/integration seam yang disetujui orchestrator, `src/accounting/inventory-posting.ts`
- Test: `tests/inventory-adjustment-reversal.test.ts`, `tests/inventory-reversal-concurrency.test.ts`, `tests/posting-active-opname-guard.test.ts`

**Dependencies:** Tasks 7-9; XG-1 tetap fail-closed untuk refund overlap.

**Interfaces:**
- Consumes: first-class adjustment rows, exact reversal journal seam, approval service, conflict scan helper.
- Produces:
  ```ts
  export interface AdjustmentReversalApprovalPayload {
    actionType: 'inventory.adjustment.reverse'; adjustmentId: string; documentNo: string;
    movementId: number; inverseQtyExact: string; unitCostMinor: string; amountMinor: string;
    reasonCode: OpnameReasonCode; note: string;
  }
  export interface InventoryAdjustmentReversalDto {
    id: string; adjustmentId: string; reversalMovementId: number; journalId: string | null;
    journalState: 'posted'|'not_required_zero_value'; reasonCode: OpnameReasonCode; note: string;
    approvalId: string | null; createdAt: string;
  }
  export function reverseInventoryAdjustment(db: DatabaseSync, actor: ActorContext, input: {
    adjustmentId: string; reasonCode: OpnameReasonCode; note: string; idempotencyKey: string;
    approval?: { approvalId: string; code: string };
  }): InventoryAdjustmentReversalDto;
  ```
  Route: `POST /api/inventory/adjustments/:id/reverse`.

**Acceptance criteria:**
- [ ] Reversal whole adjustment exactly inverse qty/cost original, satu per adjustment, movement `reversal` dengan `reversal_of` original, journal inverse/zero-state, immutable original.
- [ ] Reversal memerlukan `inventory.reversal.create` + approval universal sesuai ADR; approval payload exact.
- [ ] Reversal tidak mengubah opname session posted menjadi cancelled/open dan tidak menjadi refund/revenue/payment effect.
- [ ] Reversal negative/positive menjalankan stock availability policy; failure rollback total dan approval tidak consumed.
- [ ] Existing partial unique reversal constraint/race menghasilkan one success + one conflict/idempotent truthful.
- [ ] Generic `postReversal`/legacy reversal path ditolak untuk item+location active opname setelah mengevaluasi semua original rows by ref dalam transaction yang sama, termasuk transfer dua lokasi; adjustment yang dibuat posting session sendiri tidak salah diklasifikasikan.
- [ ] Standalone manual adjust path existing/legacy juga ter-guard atau fail-closed selama exact migration transition; tidak ada bypass ke `postAdjust` legacy untuk active overlap.
- [ ] Audit reversal/audit denial ditulis atomic/bounded.

**Negative tests required:**
- [ ] Unauthorized/cross-location reversal ditolak; detail luar scope non-enumerating.
- [ ] Double reversal concurrent two child processes → exactly one success.
- [ ] Reversal overlap active opname ditolak; race activation vs reversal serialized.
- [ ] Approval invalid/mismatch/expired/self-decide ditolak.
- [ ] Reversal yang akan melanggar negative stock policy rollback total.
- [ ] Original adjustment/update/delete diblokir trigger immutable.

**Verification:**
- [ ] `node --test tests/inventory-adjustment-reversal.test.ts tests/inventory-reversal-concurrency.test.ts tests/posting-active-opname-guard.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing once-only/inverse/journal/immutable fixtures.
- [ ] Implement reversal service atomik dan exact journal inversion.
- [ ] Implement shared active-opname overlap guard dan integrasikan ke generic reversal/adjust sekecil mungkin.
- [ ] Jalankan child-process races, focused tests, full verify, commit.

### Task 11 — Adjustment read models, reporting minimum, kartu stok data projection, anti-fraud inputs

**Files:**
- Create: `src/opname/read-models.ts`, `src/opname/reporting.ts`, `src/opname/antifraud-projection.ts`
- Modify: `src/server/inventory-adjustment-routes.ts`, `src/server/opname-routes.ts`, `src/read-models.ts` hanya untuk kartu stok/movement drilldown data seam
- Test: `tests/opname-read-models.test.ts`, `tests/opname-reporting.test.ts`, `tests/opname-antifraud-projection.test.ts`, `tests/stock-card-adjustment-drilldown.test.ts`

**Dependencies:** Tasks 7-10.

**Interfaces:**
- Consumes: posted session/adjustment/reversal/journal/audit facts, permission helpers.
- Produces:
  ```ts
  export interface KeysetPage<T> { rows: T[]; nextCursor: string | null }
  export function listOpnameSessions(db: DatabaseSync, actor: ActorContext, filter: {
    locationId?: number; status?: OpnameSessionStatus; from?: string; to?: string; cursor?: string; limit?: number;
  }): KeysetPage<OpnameSessionDto>;
  export function readOpnameSessionDetail(db: DatabaseSync, actor: ActorContext, sessionId: string): unknown;
  export function listInventoryAdjustments(db: DatabaseSync, actor: ActorContext, filter: {
    itemId?: number; locationId?: number; reasonCode?: OpnameReasonCode; actorUserId?: string; from?: string; to?: string; cursor?: string; limit?: number;
  }): KeysetPage<InventoryAdjustmentDto>;
  export function readInventoryAdjustmentDetail(db: DatabaseSync, actor: ActorContext, adjustmentId: string): unknown;
  export function readOpnameVarianceReport(db: DatabaseSync, actor: ActorContext, filter: Record<string, unknown>): unknown;
  export function readShrinkageReport(db: DatabaseSync, actor: ActorContext, filter: Record<string, unknown>): unknown;
  export function readAdjustmentPatternReport(db: DatabaseSync, actor: ActorContext, filter: Record<string, unknown>): unknown;
  ```
  Routes reports sesuai spec: `/api/inventory/reports/opname-variance`, `/api/inventory/reports/shrinkage`, `/api/inventory/reports/adjustment-patterns`.

**Acceptance criteria:**
- [ ] Read models scoped sebelum aggregation; company-wide hanya owner/all-location context atau `accounting.company.read` untuk report accounting-related sesuai spec.
- [ ] Variance report memuat session/document/line/item/location/counted/book/variance/reason/counter/reviewer/poster/approval/interim summary/status reversal; value hanya `inventory.cost.read`.
- [ ] Shrinkage exact: gross loss/gain tidak di-net; net ditampilkan terpisah; value dari posted `amount_minor`, bukan current cost/price.
- [ ] Patterns deterministic: item/actor/location recurring, repeated same-sign variance, recount count; threshold/window input filter, bukan fraud verdict.
- [ ] Kartu stok/movement drilldown data mengait movement adjust/reversal ke adjustment document, reason/note/actor/session/line/reversal; legacy adjustment label `legacy/uncategorized` tanpa backfill karangan.
- [ ] Anti-fraud projection menyediakan facts detector-consumable: posted opname adjustment/session/approval/counter/reviewer/poster/reversal links dan invariant rows; legacy uncategorized tetap uncategorized.
- [ ] Tidak ada detector/report mutation side effect atau write lock.

**Negative tests required:**
- [ ] Actor tanpa opname/adjustment read tidak dapat report terkait; cross-location tidak bocor.
- [ ] Cost/value redaction without `inventory.cost.read` di semua report/detail.
- [ ] Filter cursor malformed/disallowed sort injection/body/query oversized ditolak aman.
- [ ] Opname detail dalam adjustment patterns hanya muncul bila actor juga punya `inventory.opname.read`.
- [ ] Legacy adjustment tidak dipaksa masuk reason taxonomy.

**Verification:**
- [ ] `node --test tests/opname-read-models.test.ts tests/opname-reporting.test.ts tests/opname-antifraud-projection.test.ts tests/stock-card-adjustment-drilldown.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis golden reporting fixtures gross/net/value/redaction/patterns.
- [ ] Implement read models query exact bigint-safe dan keyset pagination.
- [ ] Implement kartu stok drilldown seam tanpa mengubah movement truth.
- [ ] Implement anti-fraud projection read-only.
- [ ] Jalankan focused tests dan full verify, commit.

### Task 12 — Opname UI create/count/review/approve/post desktop+mobile

**Files:**
- Create: `src/client/screens/OpnameScreen.tsx`, `src/client/screens/opname-model.ts`
- Modify: `src/client/App.tsx`, `src/client/api.ts` atau `src/client/opname-api.ts`, `src/client/types.ts`, `src/client/format.ts`, `src/client/styles.css`
- Test: `tests/client-opname-model.test.ts`; browser evidence detail di Task 14

**Dependencies:** Tasks 6, 8, 11. Wajib memakai skill lifecycle repo: `frontend-ui-engineering` + `no-ai-design-slop` saat implementation/review UI.

**Interfaces:**
- Consumes: typed opname API contract dan server redaction states.
- Produces UI flows: session list/create, count sheet, review variance, recount/accept/exclude, approve review, approval-required handoff, post result.

**Acceptance criteria:**
- [ ] Default cashier tanpa permission tidak melihat menu/opname affordances.
- [ ] Count sheet mobile-friendly: item name/SKU/unit snapshot, input decimal text, note, zero confirmation eksplisit, submitted status, retry idempotent setelah unknown network outcome.
- [ ] Blind mode tidak menampilkan/menyimpan book/variance/cost di client state; visible mode hanya sesuai server response permission.
- [ ] Review screen menampilkan variance, interim movement summary, recount/accept/exclude reason/note, valuation unavailable state, conflict state, approval requirement state.
- [ ] Posting handoff approval menggunakan existing approval UX; payload summary exact dan link session; rejection/expiry/cancellation states jelas.
- [ ] UI tidak memakai `Number(...)` untuk exact arithmetic; parsing/formatting presentation-only dan string canonical dipertahankan.
- [ ] Responsive mobile minimum: touch targets besar, decimal keyboard/text input, destructive/zero confirmation, loading/empty/error/disabled/conflict states lengkap.
- [ ] Tidak ada offline persistent queue; network unknown outcome menginstruksikan retry dengan idempotency key sama.
- [ ] Tidak ada attachment upload, import, barcode camera, atau maintenance repair affordance.

**Negative tests required:**
- [ ] Model test permission-shaped: unauthorized menu/action tidak dirender dan API denial tetap server-side.
- [ ] Malformed qty client-side ditolak sebelum submit tanpa mengubah canonical string valid.
- [ ] Zero count confirmation wajib; missing count tidak disamakan dengan zero.
- [ ] Stale version/conflict/approval required/expired/unknown network states memiliki copy/behavior berbeda.
- [ ] Cost tidak dirender pada fixture tanpa cost permission.

**Verification:**
- [ ] `node --test tests/client-opname-model.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis model/state tests dulu untuk exact strings, redaction, approval/error states.
- [ ] Implement typed API/model tanpa business arithmetic float.
- [ ] Implement screen dengan design system existing dan responsive/accessibility states.
- [ ] Jalankan focused tests, typecheck/full verify, commit.

### Task 13 — Adjustment/report UI dan kartu stok drilldown UI

**Files:**
- Create: `src/client/screens/InventoryAdjustmentsScreen.tsx`, `src/client/screens/inventory-adjustments-model.ts` atau integrasi screen admin yang sudah ada bila struktur mengharuskan
- Modify: `src/client/screens/StockScreen.tsx`, `src/client/screens/stock-model.ts`, `src/client/App.tsx`, `src/client/opname-api.ts`, `src/client/types.ts`, `src/client/format.ts`, `src/client/styles.css`
- Test: `tests/client-inventory-adjustments-model.test.ts`, `tests/client-stock-drilldown-model.test.ts`; browser evidence detail di Task 14

**Dependencies:** Tasks 9-12. Wajib `frontend-ui-engineering` + `no-ai-design-slop`.

**Interfaces:**
- Consumes: adjustment read/report APIs, reversal endpoint, kartu stok drilldown read model.
- Produces UI flows: manual correction form, adjustment list/detail, reversal action/approval state, variance/shrinkage/patterns reports, kartu stok adjustment context links.

**Acceptance criteria:**
- [ ] Manual correction form memakai qty/cost strings exact, reason taxonomy localized, note requirement, positive cost requirement, approval-required handoff.
- [ ] Adjustment detail menampilkan document no, source kind, opname session/line link bila ada, movement/journal/reversal links, actor/approval/immutable state.
- [ ] Reversal action permission-shaped, reason/note/approval states lengkap, once-only/already-reversed state truthful.
- [ ] Reports responsive dan permission-shaped; value hidden/redacted tanpa cost permission; gross loss/gain/net tidak misleading.
- [ ] Kartu stok adjustment rows memakai document/reason/note/session/reversal context; legacy rows diberi label uncategorized; running balance tetap movement ledger truth.
- [ ] Tidak ada fake proof/attachment/import/batch repair UI.

**Negative tests required:**
- [ ] Unauthorized/reversal-disabled/approval-required/already-reversed states terpisah dan jelas.
- [ ] Cross-location/non-enumerating error tidak membocorkan object.
- [ ] Zero-cost/zero-value state tidak ditampilkan sebagai journal palsu/missing error bila `not_required_zero_value`.
- [ ] Cost redaction fixture tidak menampilkan cost/value.
- [ ] Client tidak mengubah exact strings menjadi numbers untuk arithmetic.

**Verification:**
- [ ] `node --test tests/client-inventory-adjustments-model.test.ts tests/client-stock-drilldown-model.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis model tests untuk state matrix/redaction/exact formatting.
- [ ] Implement screens/forms/reports/drilldown dengan existing design tokens/patterns.
- [ ] Jalankan focused tests, typecheck/full verify, commit.

### Task 14 — Final acceptance matrix, browser evidence, multi-process hardening, verify final

**Files:**
- Modify: `tests/browser-qa/run.ts` dan helper browser QA terkait
- Create/Modify: browser fixtures/artifacts paths mengikuti convention repo
- Test: seluruh test opname/adjustment/accounting/permission/approval/client yang terdampak, plus `tests/opname-final-invariants.test.ts` bila belum ada

**Dependencies:** Tasks 1-13.

**Interfaces:**
- Consumes: seluruh public/API/domain interfaces tasks sebelumnya.
- Produces: final evidence matrix yang memetakan spec §21 ke tests/browser artifacts; tidak ada interface runtime baru.

**Acceptance criteria:**
- [ ] Browser evidence desktop/mobile untuk create session, blind count, zero confirmation, submit review, recount, accept/exclude, approve review, approval-required flow, posting result, manual correction, reversal, reports.
- [ ] Browser evidence permission-shaped untuk cashier default no access, admin conservative access, owner/approval actor, cost/no-cost visibility.
- [ ] Browser evidence error/conflict/approval expired atau rejection state yang realistis, bukan hanya happy path.
- [ ] Multi-process child-process race suite lengkap: activation same location, count idempotency, review/approve race, posting double-post, manual adjust overlap, reversal once-only.
- [ ] Final invariant tests: posted opname nonzero ↔ adjustment+movement+journal/zero-state+audit links lengkap; reversal exactly inverse/once-only; no orphan adjustment/movement; qty conservation per item/location cocok movement ledger.
- [ ] Static guard: tidak ada canonical qty/money opname baru sebagai `REAL`/raw JSON number/float arithmetic; tidak ada import/batch/attachment/maintenance scope.
- [ ] Matrix §9 dokumen ini ditandai lengkap dengan link test/browser artifact per row.
- [ ] `npm run test:browser` dan `npm run verify` hijau tanpa skip/mocked permission/journal pada acceptance akhir.

**Negative tests required:**
- [ ] Unauthorized, cross-location, stale session, double-post, approval mismatch, cost-unavailable, movement-conflict, missing mapping seluruhnya punya evidence final.
- [ ] Browser console/error regression tidak ada; denial tidak membocorkan cost/location/secret.
- [ ] Restore/sequence simulation document number tidak collision; failed posting tidak meninggalkan partial sequence effect.

**Verification:**
- [ ] `npm run test:browser`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis browser scenario/selectors/fixtures nyata; jangan screenshot halaman kosong sebagai bukti.
- [ ] Jalankan browser harness dan perbaiki defect UI/API lewat task fix TDD terpisah.
- [ ] Jalankan final invariant/static guard/multi-process suite.
- [ ] Jalankan full verify.
- [ ] Commit browser QA harness/test evidence code; artifact besar mengikuti convention repo dan tidak memasukkan secrets.

## 9. Mapping exhaustive acceptance criteria spec §21

| Spec §21 acceptance criterion | Tasks yang membangun | Verifikasi utama |
|---|---|---|
| Owner gates blocking relevan terjawab tertulis | Preconditions §3, T1, T5, T7, T9 | decision record/owner gate evidence + structural review sebelum runtime |
| Permission registry validation pass dan tidak ada route/job/internal surface yatim | T1, T6, T8, T9, T10, T11 | registry coverage tests, `tests/permission-coverage.test.ts`, opname API security tests |
| Exact quantity posture OP-G1/ADR; tidak ada canonical qty/money baru sebagai `REAL`/JSON number | T1-T14 | exact parser/schema static guards, API contract tests, final static guard |
| Lifecycle, count, review, approval, posting, reversal berfungsi dengan tests section 19 | T3-T10, T14 | focused lifecycle/count/review/posting/reversal/approval tests + child-process races |
| Posting opname tidak pernah otomatis dan rollback selalu all-or-nothing | T4-T8, T14 | no-movement-before-post assertions, crash-before-commit tests, journal/mapping/audit rollback tests |
| Immutable triggers/invariants terbukti di database | T1, T4, T7, T10, T14 | trigger update/delete tests, final invariant tests |
| Laporan variance/shrinkage/patterns cocok fixture dan tidak membocorkan cost/location | T11, T13, T14 | reporting goldens, redaction/permission tests, browser evidence |
| Audit dan anti-fraud source links cukup untuk drill-down tanpa payload berbahaya | T3-T11, T14 | audit action/payload tests, anti-fraud projection fixtures, bounded payload review |
| Tidak ada import, batch/expiry, attachment blob, atau maintenance repair menyelinap | T1-T14 | schema static no-placeholder, API unknown-key tests, UI scope review, final static guard |
| `npm run verify` pass plus focused multi-process child-process race tests | T14 | `npm run verify`, race suite, `npm run test:browser` |

## 10. Remaining owner gates yang benar-benar masih terbuka

ADR 0014 sudah memutuskan dan **jangan dibuka ulang**: quantity scale 6, money minor scale 2, blind default, visible memerlukan `inventory.stock.read`, recount ideal actor berbeda dengan exception bertanda, semua posting opname/reversal approval, negative manual adjustment universal approval, positive manual correction threshold zero sampai owner menetapkan angka lain, one active session/location, conflict policy conservative, `count_snapshot_cost`, positive opname tanpa explicit cost bebas, zero-value `not_required_zero_value`, cashier no-access/password-only baseline, admin tidak default post approval/reversal/cost, explicit item list canonical.

Gerbang yang masih terbuka dan relevan:

| Gate | Status | Dampak pada plan | Rekomendasi conservative sementara |
|---|---|---|---|
| OP-G3 exception procedure | **Open owner gate saat exception dipakai** | Base implementation dapat menandai same-actor; exception tidak dapat dianggap sah tanpa prosedur tertulis. | Actor berbeda untuk recount variance non-zero; exception staffing kecil harus owner-approved per session/periode dan evidence terlihat. |
| OP-G8/XG-3 role matrix | **Open owner gate blocking activation** | Menentukan seed/grant production untuk keys baru, mobile/count access, remote/PIN exact. | Cashier no access; count/review/post password-only; admin tidak default post approval/reversal/cost; PIN tidak ditambah. |
| OP-G11 batch/expiry factual confirmation | **Open implementation baseline check** | Bila batch/expiry sudah ada, spec invalid dan lane stop. | Konfirmasi schema/readiness sebelum Task 1; jangan aggregate. |
| OP-G12 internal review actor separation | **Open owner gate blocking Task 5 enforcement choice** | Menentukan apakah reviewer approve harus berbeda dari counter untuk variance non-zero. | Recommended ya; financial posting approval tetap kontrol utama. |
| OP-G14 zero-value approval semantics | **Open owner gate blocking Task 7/9** | Metric amount-only tidak menangkap zero-cost qty effect bila threshold dibaca strict `amount > 0`. | Gunakan universal approval (`limit NULL`) untuk opname/reversal/negative correction dan positive correction sampai owner menetapkan angka/semantics lain. |
| OP-G13 full-location helper | **Open future activation gate, non-blocking V1** | Helper tidak dibangun V1. | Explicit item list canonical; helper future harus materialize explicit lines. |
| XG-1 refund overlap active opname | **Open cross-module gate** | Tidak blocking opname V1 selama refund belum ada; blocking refund lane yang menyentuh inventory overlap. | Fail-closed sampai diputus. |
| XG-2 threshold metric extension | **Open future owner gate** | V1 tetap amount-only; tidak ada quantity/count metric. | Jangan extend evaluator selain exact bigint amount bugfix. |
| XG-4 migration order/renumber | **Open orchestrator integration gate** | Semua migration lane-local harus renumber. | Orchestrator schema lock dan renumber saat integrasi. |
| XG-6 exact SQLite representation reconciliation | **Open cross-lane exact-money gate** | Blocking exact movement handoff aktual. | Reconcile/versionkan representation sebelum count/posting production. |
| Exact-money legacy operational gates | **Open cross-lane owner/operator gates** | Migration execution mode, rollback acceptance, legacy cleansing, API compatibility, posting-idempotency compatibility memengaruhi exact movement prerequisite. | Rehearsal production-like backup, explicit maintenance/backup-restore-only bila owner menerima; opname tidak memutuskan sendiri. |

### Technical decisions yang bukan owner gates tetapi harus dibekukan saat execution

- Nama final exact movement columns/read model bila exact-money lane tidak memakai `qty_scaled`/`unit_cost_minor`; orchestrator menulis mapping sebelum Task 4.
- Implementasi exact movement insert seam, selama tidak membuat writer paralel dan invariant immutable/sign semantics terbukti.
- Apakah `src/opname/idempotency.ts` memakai table `posting_requests` existing dengan prefix key baru atau mengekstrak table generic `mutation_requests`; jangan mengubah semantics key legacy.
- Format visual UI final selama aksesibilitas/mobile/anti-ambiguity/anti-slop requirements terpenuhi.
- Apakah session lifecycle transition key internal disimpan di `posting_requests` atau domain metadata; replay/conflict semantics harus sama.

## 11. Risks dan mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Exact movement migration belum selesai/drifting | High | Hard precondition §3.2; lane stop daripada membangun `REAL` writer paralel. |
| Migration number collision dengan exact-money/refund lane | High | Lane-local labels only; orchestrator schema lock/renumber; docs warn explicitly. |
| Approval amount metric melewatkan zero-value quantity manipulation | High | OP-G14 gate; conservative universal approval interpretation; exact bigint evaluator. |
| Canonical hash mismatch legacy posting vs approval | Medium/High | Opname canonical mutation envelope untuk key baru; tidak mengubah hash legacy; tests compatibility. |
| Count highwater/stock read race | High | Highwater+book qty+observation insert dalam `BEGIN IMMEDIATE`; multi-process tests. |
| Adjustment reversal memisahkan inventory dari journal/approval | High | One transaction all-or-nothing; exact inverse cost/qty; once-only constraints/races. |
| Blind count leakage melalui API/debug/report | High | Server-side redaction mapper, route tests assert keys absent, report permission filtering. |
| Scope creep import/attachment/batch repair | Medium | Explicit non-goals, schema static no-placeholder, UI review, final static guard. |
| UI client converts exact strings to numbers | Medium | typed API/model tests, static review, browser evidence, formatting presentation-only. |
| Document number collision after restore rollback | Medium | Transactional sequence + UUID suffix; restore/sequence fixture; no COUNT(DISTINCT) algorithm. |

## 12. Explicit non-goals

Implementation lane tidak boleh menambahkan atau “menyempurnakan” hal berikut:

1. Import Excel/CSV count massal, preview batch, atau parser file apa pun.
2. Attachment/foto/blob/hash/file upload pada count/session/line.
3. Batch/expiry inventory model atau batch-aware counting.
4. Multi-location/company-wide session atau parallel active sessions per location.
5. Offline/PWA persistent count queue atau local encrypted evidence storage.
6. Barcode camera scanning native.
7. Quantity/count threshold metrics atau policy-engine extension selain exact bigint amount evaluator.
8. Configurable reason taxonomy atau reason tambahan.
9. Account-per-reason/manual account selection.
10. Batch maintenance repair saldo/alokasi atau tombol maintenance satu-klik.
11. Refund/return semantics, cash refund, restock from return, atau XG-1 resolution selain fail-closed guard.
12. Full exact-money migration/cleansing immutable ledger; opname hanya consume handoff dan membuat seam integration minimum yang disetujui.
13. ML/anomaly scoring baru atau fraud verdict; reporting patterns deterministic saja.
14. Backdating accounting recognition ke tanggal count.
15. Helper full-location/all-master-items count sheet; future only setelah OP-G13.
16. Transfer custody aging atau in-transit inference; movement transfer tetap factual ledger rows apa adanya.

## 13. Execution checkpoints

### Checkpoint A — foundation ready (after Tasks 1-2)

- [ ] Owner/orchestrator gate freeze documented.
- [ ] Migration lane-local clean/atomic, no new REAL/placeholders.
- [ ] Permission/action validators registered without granting unintended access.
- [ ] Exact primitives/idempotency/document numbers green.
- [ ] Orchestrator review before lifecycle/domain write paths.

### Checkpoint B — count/review core (after Tasks 3-6)

- [ ] Session lifecycle/count/review backend + API green.
- [ ] Exact highwater/book qty/cost snapshot proven.
- [ ] Blind/visible/location/CSRF/audit negative tests green.
- [ ] No posting endpoint active yet.
- [ ] Orchestrator review before financial posting.

### Checkpoint C — financial write core (after Tasks 7-10)

- [ ] Opname posting/manual correction/reversal backend + API green.
- [ ] Approval consume+posting atomicity and exact bigint policy proven.
- [ ] Movement/journal/audit/idempotency rollback total proven.
- [ ] Multi-process double-post/overlap/reversal races green.
- [ ] Owner/orchestrator review before UI.

### Checkpoint D — complete (after Tasks 11-14)

- [ ] Reports/read models/antifraud projection green.
- [ ] UI desktop/mobile implemented and anti-slop reviewed.
- [ ] Browser artifacts cover acceptance matrix.
- [ ] `npm run verify` and `npm run test:browser` green.
- [ ] Implementation report maps every §21 row to concrete evidence.
- [ ] Patrick ownership gate review before merge/integration.

## 14. Docs-only lane validation performed saat plan ditulis

Structural self-review docs-only sudah dilakukan terhadap file ini dengan hasil:

- Delapan output wajib user ada: serial task breakdown dengan files/interfaces/acceptance/verification; exact-quantity discipline; atomicity/idempotency per mutation; permission model/location/approval; negative test requirements per task; owner gates format 0014; migration numbering lane-local/provisional + renumber instructions; explicit non-goals.
- Format mengikuti `receivables-core-implementation-plan.md`: source authority, global constraints, dependency graph, migration warning, integration boundaries, serial/parallel, task breakdown, acceptance mapping, owner gates, risks, checkpoints, docs-only validation.
- Ada 14 task; setiap task memiliki files, dependencies, interfaces consumes/produces, acceptance criteria checklist, negative tests, verification commands, dan steps.
- Baseline dikoreksi eksplisit dari spec v12/sequencing v13 menjadi current schema v14; nomor migration v15/v16 dinyatakan non-final dan bergeser bila exact-money/receivables/refund lane memakai nomor lebih dulu.
- Review internal menemukan dan memuat gap executable yang tidak boleh disembunyikan: approval evaluator current safe-integer number, journal wrapper current `void`/float legacy, posting-vs-approval canonical hash mismatch, input `reason` yang hilang untuk approval payload opname, dan ambiguity zero-value approval amount-only sebagai OP-G14.
- Cross-check factual terhadap sumber sudah dilakukan saat penulisan: permission keys/action types §11.1/§11.2, endpoint dan permission per-route §12 (termasuk `submit-review` yang menerima `.count` atau `.review`), audit action names §15.2, document number generation §16.7, owner gates OP-G1…OP-G13 §20, acceptance criteria §21 (10 rows — semua terpetakan di §9 dokumen ini), XG-1/XG-2/XG-3/XG-4/XG-6 dan stop conditions sequencing plan, control floor ADR 0014, serta export nyata `exact-values.ts`/`canonical-json.ts`/`posting.ts`/`approvals.ts`/`permission-registry.ts` yang dirujuk interface plan.
- Structural check: 14 task, setiap task memuat Files/Dependencies/Interfaces/Acceptance criteria/Negative tests/Verification/Steps; code fence seimbang; tidak ada placeholder/TODO.
- Dokumen ini tidak mengklaim runtime verification karena lane memang docs-only.
