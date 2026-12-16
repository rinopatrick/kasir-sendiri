# Static debt payoff plan pasca-migrasi exact-money — 2026-12

Lane: `plan-post-migration-static-debt`  
Sifat: analisis read-only + planning. Tidak ada perubahan pada `src/`, `scripts/` implementation guard, `package.json`, atau lockfile di lane ini.

## Ringkasan eksekutif

`node scripts/check-exact-money-static.ts` pada baseline frozen saat ini pass dengan **66 baselined legacy debt entries**. Baseline bukan daftar bug aktif yang masih broken di EM10; mayoritas adalah referensi compatibility yang sengaja dibekukan setelah fix lanes membuat runtime bercabang exact/legacy. Semua entry memakai alasan provenance yang sama: debt hilang setelah migrasi EM10 produksi selesai dan compatibility baseline dibuang.

Dua rule families:

| Rule | Count | Makna |
|---|---:|---|
| `no-em10-retired-column-reference` | 39 | SQL/type flow di runtime modules masih memuat cabang non-retired atau referensi transitional ke kolom yang physically retired di EM10. |
| `no-new-real-money-column` | 27 | Deklarasi REAL money/qty/percent pada schema/migration authority. Sebagian adalah DDL historis/transitional; satu adalah controlled projection yang harus direclassify atau dir redesign secara eksplisit. |

Rencana payoff dibagi menjadi 7 lane siap-dispatch di `lane-prompts/post-migration/`. Urutan dirancang agar runtime consumer dibersihkan lebih dulu, barulah migration/schema compatibility authority dipangkas atau direclassify. Ini mencegah dua failure mode: runtime masih membutuhkan kolom yang dihapus, atau migration/continuity evidence dihapus sebelum owner memutuskan replayability requirement.

## Sumber yang dipakai dan hubungan dengan audit existing

Lane ini sengaja membangun di atas audit existing, bukan menduplikasinya:

- `docs/reviews/em10-legacy-columns-wide-2026-12.md`: inventaris object retired, probe EM10, dan prioritas fix pre-migration. Audit itu membuktikan beberapa path dulu broken; fix lanes kemudian menambahkan dual-mode exact/legacy. Karena itu temuan audit tidak boleh dibaca sebagai “masih broken” pada HEAD frozen.
- `docs/ops/exact-money-production-migration-runbook.md`: final state valid adalah schema `905`, EM10 retirement marker `retired`, exact-only shape, smoke POS pass, backup protected final. Runbook juga mencatat verification repo `66 baselined legacy debt entries`.
- `scripts/exact-money-static-baseline.json`: 66 entries dengan owner/reason/issue/expiry provenance.
- `scripts/check-exact-money-static.ts` dan `scripts/write-exact-money-static-baseline.ts`: baseline regeneration harus owner-provenanced; stale baseline entries fail closed.

Temuan implementation yang relevan tetapi **tidak di-fix** dalam lane planning ini:

1. Audit lama mencatat `legacyOutboxRealAmount` di `src/receivable-reminders/store.ts` tampak mengembalikan integer minor langsung sebagai `Number`, padahal legacy REAL secara migration semantics adalah major-unit. Ini harus ditangani/dihapus dalam lane reminders pasca-migrasi, bukan diam-diam dianggap sumber kebenaran.
2. Probe lama pada expected drawer cash menemukan `sale cash payment exact evidence unavailable`. Itu bukan bukti legacy-column reference, tetapi potensi gap evidence exact atau runtime terlalu strict terhadap data lama. Ia harus tetap menjadi input triage terpisah bila muncul lagi setelah cleanup.

## Inventaris cluster dan prioritas

Entry numbers mengacu urutan 1-based dalam `scripts/exact-money-static-baseline.json`.

| Cluster | Entries | File | Prioritas | Risiko payoff | Lane prompt |
|---|---:|---|---|---|---|
| C1 payment/drawer exact-only | 12 | `src/payments.ts` entries 34-45 | P0 | High | `lane-prompts/post-migration/01-payment-drawer-exact-only.md` |
| C2 movement posting/inventory writes | 11 | `src/posting.ts` entries 46-54; `src/accounting/sale-posting.ts` entry 5; `src/opname/stock.ts` entry 33 | P0 | High | `lane-prompts/post-migration/02-movement-posting-exact-only.md` |
| C3 accounting/catalog read models | 6 | `src/accounting/read-models.ts` entries 2-4; `src/accounting/drawer-reconciliation.ts` entry 1; `src/read-models.ts` entries 55-56 | P1 | Medium-high | `lane-prompts/post-migration/03-accounting-read-models-exact-only.md` |
| C4 sales returns/reversals | 6 | `src/sales-returns/returnable.ts` entry 61; `reversal.ts` entries 62-63; `service.ts` entries 64-66 | P1 | High | `lane-prompts/post-migration/04-sales-returns-exact-only.md` |
| C5 receivable reminder outbox | 4 | `src/receivable-reminders/store.ts` entries 57-60 | P1/P2 | Medium | `lane-prompts/post-migration/05-receivable-reminders-exact-only.md` |
| C6 schema/migration compatibility authority | 27 | `src/db/schema.ts` entries 18-32; `src/db/exact-money-em7-migration.ts` entries 6-17 | P2 tetapi blocking zero-debt | Very high | `lane-prompts/post-migration/06-schema-migration-compat-prune.md` |
| C7 static guard closeout | 0 direct entries; governs all 66 | static guard/baseline/docs | Final gate | Medium | `lane-prompts/post-migration/07-static-guard-zero-baseline-closeout.md` |

Total: 12 + 11 + 6 + 6 + 4 + 27 = **66**.

## Analisis per cluster

### C1 — payment/drawer exact-only (12 entries, P0, high risk)

`src/payments.ts` memuat compatibility pada write/read paling sensitif: cash-session open/close, sale document insert, payment allocation insert, item price lookup, change query, dan expected drawer cash. Kolom retired yang terlibat: `items.price`; `sale_documents.total`, `total_paid`, `change_amount`; `payment_allocations.amount`; `cash_sessions.opening_float`, `expected_cash`, `counted_cash`, `difference`.

Resolution bukan rename sederhana:

- `total_paid` legacy adalah semantic lama. Authority final adalah split `total_tendered_minor + total_financed_minor`, dengan invariant `total_tendered_minor + total_financed_minor - total_minor = change_minor`.
- Nilai harus tetap integer minor/exact; tidak boleh ada fallback `Number()`/parseFloat/faktor 100 baru.
- Dual-mode branch saat ini sudah memilih exact pada retired state, sehingga payoff idealnya deletion-only. Risiko tetap high karena deletion salah dapat memutus POS/drawer/payment production path.

Kapan resolved: `src/payments.ts` tidak lagi memiliki SQL/runtime branch ke legacy retired columns, regression tests exact-only pass, baseline regenerated tanpa 12 entries ini.

### C2 — movement posting/inventory writes (11 entries, P0, high risk)

Cluster ini meliputi movement writer/valuation di `src/posting.ts`, sale posting cost lookup di `src/accounting/sale-posting.ts`, dan opname stock write/read di `src/opname/stock.ts`. Kolom retired: `movements.qty`, `unit_cost`, `unit_price`, `discount_percent`, plus `items.price` lookup.

Resolution harus mempertahankan inventory invariants:

- quantity authority `qty_scaled` dengan scale 10^-6;
- money authority `*_minor` integer scale-2;
- sign/location semantics sale/purchase/transfer/adjust/bundle/reversal tidak berubah;
- movement immutability dan reversal semantics tidak berubah.

Risiko utama silent financial/inventory drift, bukan crash. Fuzz/property tests dan invariant tests sama pentingnya dengan typecheck.

Catatan batas: `stock_balance_projection.qty REAL` **tidak** termasuk cluster ini. Audit wide menyatakan ia controlled projection yang sengaja REAL dan bukan retired object. Keputusan finalnya ada di C6.

### C3 — accounting/catalog read models (6 entries, P1, medium-high risk)

Cluster read/decision model:

- inventory valuation reconciliation di `src/accounting/read-models.ts` membaca movement qty/cost;
- drawer variance snapshot/exception di `src/accounting/drawer-reconciliation.ts` membaca expected/counted/difference;
- catalog/stock-card compatibility reads di `src/read-models.ts`.

Audit lama membuktikan beberapa path dulu broken pada EM10. Pada HEAD frozen cabang exact sudah ada; payoff adalah menghapus cabang non-retired setelah produksi final. Risiko correctness tetap material karena drawer variance sign dan inventory transfer in/out mudah salah tanpa menyebabkan exception.

Resolution harus membuktikan exact arithmetic dan sign dengan regression tests. Helper conversion yang masih dibutuhkan migration/legacy restore tidak boleh dihapus hanya karena tidak dipakai module runtime.

### C4 — sales returns/reversals (6 entries, P1, high risk)

Sales returns berada di persimpangan payment evidence, inventory movement reversal, refund/idempotency, dan fraud audit. Entries meliputi returnable sale payment lookup, movement qty/cost reads, dan movement reversal/return writes.

Resolution harus memakai exact authority end-to-end:

- payment allocation `amount_minor`;
- sale totals `total_minor`, `change_minor`, `total_tendered_minor`, `total_financed_minor`;
- movement `qty_scaled`, `unit_cost_minor`.

Jangan membangkitkan semantic legacy `total_paid`. Partial return, full return, reversal, mixed payment channels, dan idempotency wajib diuji. Cluster ini ideally menunggu C1/C2 agar interface write/read core sudah stabil.

### C5 — receivable reminder outbox (4 entries, P1/P2, medium risk)

`src/receivable-reminders/store.ts` masih memuat insert/update compatibility ke `receivable_reminder_outbox_items.amount`. EM10 final memakai `amount_minor` dan projection exact open-items.

Resolution localized tetapi ada semantic trap: `legacyOutboxRealAmount` perlu ditangani secara eksplisit karena audit menemukan potensi mismatch minor-vs-major. Lane harus menguji create delivery, retry existing, retry new item, revalidation, skipped states, dan display formatting.

### C6 — schema/migration compatibility authority (27 entries, P2 tetapi blocking, very high risk)

Ini bukan cleanup runtime biasa. Entries berada pada authority yang menentukan schema evolution dan historical migration evidence.

`src/db/schema.ts` 15 entries:

- 14 TRUE legacy/transitional REAL declarations untuk objects yang retired EM10;
- 1 controlled projection `stock_balance_projection.qty REAL` yang **bukan retired object** menurut audit wide.

`src/db/exact-money-em7-migration.ts` 12 entries adalah rebuild DDL transition yang mempertahankan kolom legacy selama migration dual-write/evidence.

Resolution harus dimulai dari keputusan owner, bukan deletion massal:

1. Apakah repository pasca-produksi masih wajib dapat replay migration dari schema legacy v25? Jika ya, DDL historis harus tetap ada dan payoff yang sah adalah reclassification/scoping scanner, bukan penghapusan.
2. Jika replayability dipangkas, continuity/restore implications harus didokumentasikan dalam ADR dan boot/schema contract harus berubah koheren.
3. Untuk `stock_balance_projection.qty`, pilih salah satu: redesign ke scaled/exact projection dalam design terpisah, atau reclassify sebagai controlled projection dengan ADR + scanner exception sempit. Jangan mencampurnya dengan retired columns.

Lane ini blocking zero-baseline, tetapi tidak boleh naik prioritas di atas runtime lanes karena runtime masih memakai cabang compatibility sampai C1-C5 selesai.

### C7 — static guard zero-baseline closeout

Setelah C1-C6, closeout memastikan angka nol tidak dicapai dengan melemahkan guard. Scanner harus tetap menangkap seeded violations. Target normal adalah baseline `entries: []`; bila ada residual, setiap entry harus provenance baru dan tidak boleh fingerprint lama yang dilaunder.

## Dependency ordering dan rekomendasi dispatch

Semua lane implementation tetap serial sesuai `AGENTS.md`; prompt-prompt ini dapat disiapkan sekarang tetapi jangan dijalankan sebelum migrasi produksi selesai.

Urutan rekomendasi:

1. **Gate produksi final** — owner memastikan schema `905`, EM10 `retired`, post-migration smoke pass, protected final backup pass.
2. **C1 payment/drawer** — write path finansial paling sensitif, tetapi exact branch sudah aktif; bersihkan lebih awal agar sales returns tidak menumpuk di atas compatibility.
3. **C2 movement posting** — inventory write/valuation authority; dapat mengikuti C1 segera.
4. **C3 accounting/catalog read models** — setelah C2 agar valuation helper stabil; secara teknis independent tetapi overlap semantics inventory.
5. **C4 sales returns** — setelah C1+C2 karena mengonsumsi payment/sale/movement exact authority.
6. **C5 receivable reminders** — dapat dilakukan lebih awal sebagai localized lane bila orchestrator butuh pembagian risiko, tetapi default setelah C4 agar tidak ada context-switch antar financial core.
7. **C6 schema/migration compatibility prune/reclassify** — hanya setelah C1-C5 clean dan owner decision replayability/controlled projection ada.
8. **C7 zero-baseline closeout** — final gate.

Dependency graph ringkas:

```text
production migration final
├─ C1 payment/drawer ─┐
├─ C2 movement posting ─┼─> C4 sales returns ─┐
├─ C3 read models <─────┘                     ├─> C6 schema/migration decision ─> C7 closeout
└─ C5 reminders ──────────────────────────────┘
```

C3 tidak strictly blocking C4, tetapi urutan serial di atas dipilih untuk meminimalkan overlap valuation/inventory. C5 independent secara teknis, namun tetap harus selesai sebelum C6.

## Mekanisme baseline yang wajib dipatuhi lane implementation

- Jangan edit manual `scripts/exact-money-static-baseline.json`.
- Setelah scoped entries hilang, regenerate dengan `scripts/write-exact-money-static-baseline.ts` memakai owner, reason, issue, dan expires-on yang konkret.
- Stale baseline entries fail closed. Karena itu lane yang menghapus referensi tetapi tidak regenerate baseline akan merusak verification.
- Writer meregenerasi seluruh current violations. Karena lanes serial, setiap lane harus memastikan tidak ada perubahan tak terduga dari lane lain sebelum regenerate.
- Baseline bukan target kosmetik: scanner efficacy harus tetap dibuktikan oleh seeded fixtures.

## Verification expectations untuk setiap lane implementation

Minimum:

1. focused tests domain yang disebut dalam prompt;
2. `node scripts/check-exact-money-static.ts`;
3. `npm run verify` penuh (`npm run typecheck && npm run check:exact-money-static && npm test`);
4. diff review khusus untuk memastikan payoff deletion tidak mengubah rounding, sign, idempotency, authorization, atau audit evidence semantics.

Untuk cluster high risk (C1, C2, C4, C6), tambahkan review manual query-per-query terhadap daftar fingerprint/snippet baseline.

## Definition of done keseluruhan

Payoff dianggap selesai hanya bila semua benar:

- 39 runtime retired-column references tidak lagi dibutuhkan baseline karena compatibility branch dihapus atau construct sah direclassify;
- 27 REAL schema/migration entries resolved melalui kombinasi deletion/reclassification yang owner-approved;
- `stock_balance_projection.qty` memiliki keputusan eksplisit dan tidak lagi menjadi ambiguous debt;
- static guard tetap kuat terhadap seeded violations;
- baseline akhir idealnya `entries: []` atau hanya residual baru yang bukan fingerprint 66 entries awal;
- `npm run verify` pass pada final branch;
- dokumen ini diupdate dengan as-built status oleh lane closeout.

## Risiko utama yang tersisa

1. **Replayability/continuity decision** — menghapus historical DDL dapat menghilangkan kemampuan replay/recovery dari pre-migration state. Ini harus owner decision, bukan keputusan agent.
2. **Scanner precision** — reclassification yang terlalu luas dapat melemahkan ratchet dan membiarkan REAL baru masuk runtime.
3. **Silent scale/sign drift** — deletion-only tidak menjamin aman bila ada query yang salah memilih exact column tetapi test hanya no-error.
4. **Evidence gap drawer cash** — temuan insidental `sale cash payment exact evidence unavailable` tidak sama dengan legacy-column debt dan tidak boleh ditutup oleh rename/deletion.
