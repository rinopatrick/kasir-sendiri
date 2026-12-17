# Desain WS-03e: federated exact reporting bridge — 2026-12

Tanggal: 2026-12  
Status: **desain saja; belum keputusan implementation GO**  
Batas lane: dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Ringkasan keputusan

Archive-cutoff tidak boleh mengubah arti laporan. Untuk data produksi sekitar **2,9 juta sales / 10 tahun / 800–4.000 transaksi per hari**, reporting pasca-cutover wajib memakai arsitektur berikut:

```text
sealed legacy archive read-only
  → deterministic archive exact projection builder
  → versioned immutable projection artifact + projection manifest
  → boundary-aware federated report router
      ├─ archive projection untuk facts yang visibility owner-nya archive
      └─ exact operational DB untuk baseline genesis + exact/live facts
```

Keputusan inti:

1. **Tidak ada SQL union mentah** antara legacy REAL dan exact minor/scaled units. Semua archive facts yang dipakai router sudah dinormalisasi menjadi integer exact units di dalam projection artifact yang terukur, terhash, dan terikat manifest.
2. **Completeness ditentukan oleh frozen snapshot dan ingestion highwater per table**, bukan hanya timestamp bisnis. Timestamp menentukan klasifikasi waktu laporan; physical row identity menentukan exactly-once.
3. **Baseline adalah genesis state, bukan activity row.** Baseline tidak pernah muncul sebagai baris transaksi dan tidak pernah dijumlahkan sebagai movement/journal activity.
4. **Boundary day bersifat konservatif.** Karena API report saat ini bergrain tanggal `YYYY-MM-DD`, hari bisnis yang memuat exact UTC `T0` diklasifikasi `CROSSING` bila precision tidak cukup. Router tidak boleh menebak.
5. **Crossing selalu dua leg deterministic.** Aggregate additive dijumlahkan dalam bigint minor/scaled units per leg. Non-additive state seperti running balance, moving-average cost, clearing FIFO lots, outstanding piutang, dan opname variance direkonstruksi menurut oracle state, bukan di-union sebagai angka final.
6. **Fail-closed machine-readable.** Projection missing/corrupt/incomplete, manifest mismatch, partition tidak exactly-once, archive belum sealed, atau boundary precision tidak cukup menghasilkan error eksplisit. Silent truncation, partial export, atau fallback ke live-only dilarang.
7. **Oracle correctness adalah full-history/full-conversion reference pada fixture multi-tahun.** Untuk production copy, oracle diganti measurement/reconciliation artefak yang ditandatangani karena full conversion monolitik production memang sudah terbukti tidak feasible.

Dokumen ini menurunkan R21-03 dari `docs/ops/cutoff-security-hardening-2026-12.md` menjadi kontrak implementable untuk WS-03e pada `docs/ops/pre-migration-program-r2-2026-12.md`.

## 0A. Amendment R2 normatif — temporal, identity, consistency, dan scope

Amendment ini adalah **authoritative design direction** untuk R2. Bila bagian lain dokumen ini berbeda, bagian ini menang sampai seluruh dokumen direwrite; bagian lama tetap evidence/context, bukan license untuk implementasi yang menyimpang. Amendment ini menutup review adversarial F-01..F-12 dan N-01..N-08 serta closure lintas cutoff, termasuk dedupe `BASELINE_EFFECT`/`REFERENCE_COPY` dan partition counts/digests.

### 0A.1 Keputusan scope owner yang dipakai desain

| ID | Keputusan design-authoritative |
|---|---|
| OD-1 | Historical as-of inventory valuation dan piutang adalah **in-scope final bridge**. Slice awal boleh membangun current-state lebih dulu, tetapi final acceptance tidak boleh memakai `REPORT_ASOF_UNSUPPORTED` sebagai escape untuk endpoint yang dijanjikan. Kontrol UI/API historical wajib benar atau disembunyikan sampai slice final. |
| OD-2 | Timezone bisnis federated format v2 adalah `Asia/Jakarta`. `formatVersion=legacy-v1` mempertahankan behavior UTC/exact-only hanya untuk compatibility dan tidak valid untuk crossing; `formatVersion=federated-v2` adalah default crossing. |
| OD-3 | Export canonical adalah data file + sidecar manifest yang terikat `exportId`, digest data, digest canonical rows, dan report request canonical. CSV tanpa sidecar bukan evidence crossing. Export dibuat two-phase dan dipublish atomically. |
| OD-4 | Backdated/postdated operational writes tetap diizinkan sepanjang validasi domain; reporting tidak boleh menggunakan business date sebagai ownership proof. Ownership ditentukan physical ingestion/copy lineage. |
| OD-5 | Runtime partition quarantine memfailkan seluruh report/export yang universe-nya menyentuh partition terdampak sampai resolution, rebuild/reseal, dan digest baru diverifikasi. Tidak ada partial-success badge hijau. |
| OD-6 | Projection bytes disimpan content-addressed dan direplikasi minimal dua copy. Backup byte-includes manifest kecil dan reference CAS; restore drill wajib membuktikan artifact tersedia atau rebuild deterministic dari archive sebelum crossing dibuka. |

### 0A.2 Temporal/owner algebra dual-clock

1. `T0` adalah instant ingestion cutoff UTC. Ownership physical: archive-owned bila ingestion position `<T0`; exact-owned bila ingestion position `>=T0`. Tidak ada interval `(T0` yang membuang row exactly-at-`T0`. `E0` adalah economic continuity instant yang dinyatakan manifest (boundary bisnis `Asia/Jakarta`); `E0` berbeda dari `T0` dan tidak boleh disamakan implisit.
2. Setiap fact membawa tiga clock/position: `economicAt` (waktu efek bisnis), `postedAt`/`createdAt` (waktu posting domain), dan `ingestionKey` (posisi physical/monotonik per table). Filter report memakai clock yang dinyatakan per report; continuity memakai ingestion/ordering canonical; provenance menampilkan ketiganya bila relevan.
3. Business date, as-of date, aging day, checkpoint daily/monthly, dan boundary day `B0` dalam `federated-v2` dievaluasi pada `Asia/Jakarta`; manifest mencatat `businessTimezone` dan `utcOffsetTransitionPolicy`. Malformed/missing timezone fail validation, bukan fallback lokal server.
4. Classification dua-axis: semantic universe query × proof of ownership. `ARCHIVE_ONLY` hanya bila constraint proof menjamin exact tidak dapat memuat row dalam universe; `EXACT_ONLY` hanya bila constraint proof menjamin archive tidak dapat memuat row dalam universe. Tanpa proof: `CROSSING`; bila crossing tidak dapat dibuktikan exactly-once: fail-closed.
5. Copy-forward eligibility minimum: archive-owned postdated rows yang masih operational/live harus disalin sebagai `COPY_FORWARD_ACTIVITY`; open state sebagai `BASELINE_EFFECT` atau `REFERENCE_COPY` sesuai lifecycle; rows immutable terminal tidak disalin kecuali reference closure. Registry eligibility per table adalah input manifest.
6. Ordering oracle: accounting `(documentDate, postedAt, journalNo, lineNo, canonicalIdentity)`; kartu stok `canonicalMovementOrdinal`; piutang `(dueDate, invoiceCanonicalIdentity, allocationSequence)`; opname `(sessionCreatedAt, sessionId, lineNo)`.

### 0A.3 Canonical structured identity, ingestion key, dan copy lineage

Canonical identity bukan string tunggal ambigu:

```json
{"table":"accounting_journal_lines","keyVersion":1,"keyParts":[{"t":"text","v":"jrn_..."},{"t":"int","v":2}]}
```

Registry minimum: journal line `(journalId,lineNo)`; payment allocation `(paymentDocumentId,lineNo)` walau ada surrogate unique; movement memakai `canonicalMovementOrdinal` global, dengan mapping immutable ke original/archive `movements.id` dan exact physical id; opname line `(sessionId,lineNo)`; receivable document/payment memakai document id ditambah allocation sequence untuk fact turunan; audit event memakai `(sequence,eventId)`. Table tanpa monotonik id wajib memakai composite PK atau ingestion sequence yang dicatat migration. Tidak ada fact table yang boleh masuk projection/router sebelum registry entry berisi key parts, type, collation, ingestion ordering, lineage behavior, dan copy eligibility ditulis untuk table itu.

Exact DB wajib memiliki `federation_lineage` atau contract equivalent yang immutable-append untuk memetakan physical copy ke lineage original; projection-only `partition_rows` tidak cukup. Setiap output row/fact wajib dapat membawa metadata internal: `originalSourceIdentity`, `physicalCopyIdentity`, `logicalFactIdentity`, `lineageParentIdentity`, `partitionClass`, `servingOwner`, `originOwner`. `partitionClass ∈ ARCHIVE_ONLY|EXACT_NEW|COPY_FORWARD_ACTIVITY|BASELINE_EFFECT|REFERENCE_COPY|QUARANTINED`. Dedupe exactly-once dilakukan pada `logicalFactIdentity`; physical copy tidak otomatis duplicate bila precedence matrix menetapkan satu serving representation.

Precedence matrix minimum: activity reports memilih original archive untuk `REFERENCE_COPY`; state-set/live reports memilih exact/live copy atas archive sealed; opname `CASE_DETAIL` memakai exact precedence untuk session copied/live, dengan archive copy tetap provenance; `BASELINE_EFFECT` tidak pernah menjadi activity row. Duplicate output setelah precedence adalah corruption; duplicate physical yang diselesaikan precedence bukan corruption.

Highwater adalah logical position dalam ordering canonical per table, bertype dan ber-collation explicit. Text key tidak dibandingkan dengan `<=` SQL implicit; gunakan integer rowid/sequence, composite ordering tuple, atau collation canonical yang ditulis di manifest. Document numbers (`journalNo`, payment/document no, opname no) harus globally unique lintas archive/exact atau explicitly namespaced per origin dengan sequence continuity digest; ordering/API/client correlation tidak boleh bergantung pada nomor yang collision.

### 0A.4 Numeric, wire, dan hash contract

1. JSON federated-v2 memakai decimal strings: `moneyMinor` integer decimal string, `quantityScale6` decimal string dengan enam digit fraksi canonical, `percentScale6` sama. Tidak ada float untuk nilai exact. Legacy number aliases hanya pada `legacy-v1`, ditandai deprecated, dan tidak dipakai hashing/oracle.
2. `report-federation-canonical-json-sha256-v1`: UTF-8; object keys disortir UTF-16 code-unit ascending; array order canonical; bigint/integers sebagai decimal string tanpa plus/leading zero; decimal strings dinormalisasi scale; strings Unicode NFC dengan escaping JSON minimal deterministic; `null` explicit; `undefined` dilarang di input canonical; number non-integer/float dilarang.
3. CSV canonical: UTF-8 tanpa BOM, CRLF, RFC-4180 quoting, NULL/unknown sebagai empty field dengan metadata column presence, decimal canonical scale, formula-injection escaping dengan leading apostrophe untuk cell yang mulai `= + - @`, dan data digest atas bytes final file.
4. Inventory cost state menyimpan pasangan rational `costNumeratorMinor` dan `costedQtyScaled`; valuasi quantity `qScaled` adalah bigint rational `(costNumeratorMinor*qScaled)/costedQtyScaled` dengan ties away-from-zero pada satu titik rounding yang dinyatakan; tidak ada float intermediates. Checkpoint juga menyimpan akumulasi movement valuation/residual bila report memerlukan conservation per movement. Depleted-to-zero reset, negative stock, dan unvalued movement adalah exception states explicit yang fail-closed bila tidak dapat direkonsiliasi.
5. Oracle dan provenance membandingkan integer/decimal strings plus digest vectors, bukan numeric equality JavaScript.

### 0A.5 State reconstruction, baseline, dan support matrix

Continuity canonical membedakan retrospective economic state dan physical ingestion state. Canonical truth untuk economic as-of `A` adalah semua serving delta dengan `economicAt<=A` lintas archive/exact setelah precedence/dedupe. Baseline hanyalah acceleration yang dapat direcompute:

```text
economicState(A) = archiveOriginSum(A) + exactOriginSum(A)

exactOriginSum(A)   = sum exact-origin serving deltas where economicAt<=A
archiveOriginSum(A) = baselineGenesis(E0, artifactDigest)
                    + sign(A,E0) × archiveOriginDeltaMagnitude(between A and E0)

physicalState(P) = servingDelta(ingestionPosition<=P)
```

`baselineGenesis(E0)` adalah sum archive-origin serving economic effects `<E0` beserta digest/counts. Untuk `A>=E0`, delta magnitude adalah `[E0,A]`; untuk `A<E0`, delta magnitude yang dikurangkan adalah `(A,E0)`. `sign(A,E0)=+1` bila `A>=E0` dan `-1` bila `A<E0`. Origin ditentukan lineage, bukan lokasi physical copy: exact copy-forward dari archive tetap archive-origin bila logical fact sama; genuinely new exact/backdated row adalah exact-origin. Dengan demikian archive-owned postdated row tidak masuk baseline sebelum efek ekonominya, exact-owned backdated row tetap masuk retrospective economic state, dan exact-at-`T0` tidak hilang. Untuk running report: opening mengikuti `economicState` tepat sebelum `from`; activity memakai economic filter report; ownership/dedupe tetap physical. Baseline genesis tidak pernah menjadi journal/movement/payment activity. `ORIGINAL_OPENING_ACTIVITY` historical dan `MIGRATION_BASELINE_EFFECT` archive-cutoff adalah lineage berbeda; tidak dibedakan hanya oleh legacy `source_type`.

Representation matrix minimum: accounting baseline di exact baseline artifact/table per account/location/dimension; inventory per item/location plus company cost rational; clearing unresolved debit/credit lots; receivable open positions per invoice/customer; active opname per session/line/highwater. Masing-masing membawa artifact id/version/digest, algorithm version, input digest, amount/qty/lot counts, exception/resolution digest, dan visibility rule `not_activity`.

Inventory/opname memakai global `canonicalMovementOrdinal`. Highwater opname adalah posisi ordinal ini. Book quantity/cost session = baseline pada ordinal highwater + delta archive/exact sesuai posisi highwater; transfer pair dihitung satu kali per location direction. Active-at-freeze migration menyimpan immutable original evidence dan mutable recompute inputs; posting exact tidak boleh memakai highwater integer local stale.

Support matrix final: inventory valuation current+historical supported; piutang current+historical aging/open-items supported; stock-card range supported; accounting as-of/range supported. Selama slice intermediate, endpoint historical yang belum implemented mengembalikan `REPORT_ASOF_UNSUPPORTED` dan UI menonaktifkan/menandai kontrol itu; final acceptance tidak selesai sebelum support matrix OD-1 hijau.

### 0A.6 Exact-leg consistency epoch dan audit projection

Exact leg adalah mutable state, bukan immutable artifact. Provenancenya: `exactStateEpoch` = mutation-ledger sequence monotonik yang dibaca dalam satu SQLite read transaction, snapshot mode, snapshot start UTC, mutation highwater, query timestamp, row count/hash commitment. Semua exact reads untuk satu request berada dalam satu SQLite read snapshot; export besar memakai snapshot artifact/temp workspace. Concurrent mutation tidak boleh menghasilkan mixed state; bila snapshot/epoch validation gagal, error `REPORT_SNAPSHOT_INCONSISTENT` atau provenance mismatch.

Audit projection minimum berisi `eventSequence,eventId,occurredAtUtc,ingestionKey,actorId,deviceId,sessionId,locationId,action,entityType,entityCanonicalIdentity,payloadCanonicalSha256,predecessorEventId,predecessorDigest,boundaryLineage,redactionClass,attachmentRefs`. Chain verification berjalan sebelum rows emitted: archive terminal digest → exact genesis mutation/baseline digest → boundary manifest digest → first post-cutover event. Permission/redaction mengikuti matrix per report × permission × row/field/aggregate. Minimum: actor location scope filter diterapkan sebelum totals; journal whole-entry suppression behavior HEAD dipertahankan kecuali owner memutus line-level redaction; cost-hidden meredact cost/book-value fields dan aggregate cost provenance; blind opname tidak membocorkan book qty/variance sebelum stage yang sah. Provenance totals hanya atas visible universe atau di-redact explicit.

Reference/master-data closure disimpan sebagai snapshot-on-fact untuk display dimensions yang dipakai historical report (item SKU/name/unit, location, customer, bank/channel, account, opname unit). Matrix per report menyatakan field snapshot versus current-label; canonical federated default adalah snapshot-on-fact, current label hanya compatibility/display secondary. Name ordering memakai collation/locale explicit, bukan SQLite/Python default yang berubah.

Backup/availability contract: restore order adalah sealed archive digest/manifest → projection CAS bytes atau deterministic rebuild → boundary/baseline artifacts → exact DB snapshot → verification chain → enable crossing. Crossing tetap unavailable sampai chain valid; rehearsal drill harus membuktikan restore/rebuild selesai dalam maintenance window owner sebelum GO, tanpa mengklaim time-SLO produksi yang belum diratifikasi. Artifact verification lifecycle: verify manifest+bytes saat build/seal, saat open/startup artifact cache, setelah replacement, dan untuk setiap export job. Query online boleh memakai cache epoch yang open-file pinned/content-addressed; periodic verification dan epoch invalidation wajib. Verification unavailable/corrupt fail-closed.

### 0A.7 API/UI/export compatibility dan atomicity

`formatVersion` valid: `legacy-v1` exact-only compatibility, `federated-v2` canonical exact/default crossing. Negotiation: explicit invalid → `REPORT_FORMAT_VERSION_UNSUPPORTED`; crossing legacy request → `REPORT_FEDERATED_FORMAT_REQUIRED`; exact-only boleh legacy selama behavior tidak berubah. Matrix endpoint minimum mencakup journal list/detail, GL, TB, IS, BS, cash-flow/position, clearing, inventory valuation, stock card, piutang aging/open-items/detail/export, opname variance/history, audit export, dan report export. Untuk setiap route dicatat current behavior, server/client owner, default federated, exact-only fallback, crossing error, UI treatment, dan deprecation.

Matrix normatif minimum (route family → behavior):

| Route family | Federated v2 default | Exact-only fallback | Crossing/archive behavior | UI/export treatment |
|---|---|---|---|---|
| journal list/detail, GL, TB, IS, BS, cash-flow/position, clearing | server federated keyset/aggregate + provenance | legacy-v1 boleh exact-only bila projection unavailable hanya untuk universe yang terbukti exact | crossing tanpa projection/manifest valid → 409/422 machine code; tidak ada client fallback | badge owner/copy lineage; detail lookup inverse lineage |
| inventory valuation | server exact rational reconstruction current/as-of | exact-only current boleh sementara; historical intermediate `REPORT_ASOF_UNSUPPORTED` visible | crossing wajib baseline+delta dan digest; tidak ada silent current-state | kontrol tanggal disabled/visible-error sampai final supported |
| stock card list/export | server keyset `canonicalMovementOrdinal`, scale-6 strings | legacy UTC exact-only compatibility read-only | crossing wajib projection+exact snapshot; export two-phase | timezone dan provenance explicit |
| piutang aging/open-items/detail/export | server state-set reconstruction current/as-of | exact-only live state boleh bila proof ownership | crossing dedupe invoice/allocation identity; historical final supported | label ancient/copy-forward; export atomic sidecar |
| opname variance/history | server case-detail precedence exact/live | exact-only live sessions boleh | copied active archive precedence exact, archive provenance only | blind/cost redaction preserved |
| audit export | server chain-verified federated export | exact-only post-genesis boleh bila query universe exact | pre/cross genesis tanpa audit projection/chain valid → fail-closed | redaction matrix; no partial file |
| report export files | async/sync job two-phase artifact | exact-only legacy format versioned | crossing requires sidecar manifest | client-generated crossing never success |


Export protocol: create job/temp artifact → stream rows dalam consistent snapshot → compute row counts/digests dan reconciliation totals → write sidecar manifest → verify → atomic rename/publish. Failure before/during seal tidak expose partial valid file; temp cleanup/idempotent retry berdasarkan `exportJobId`. UI tidak boleh menawarkan client-generated crossing export sebagai success; label provenance membedakan `servingOwner`, `originOwner`, `partitionClass`, dan copy lineage (“Exact — copy-forward dari arsip tersegel”).

### 0A.8 Index/performance contract

Sebelum implementation planning, logical DDL projection harus lengkap; setiap indexed column ada dan typed. Minimum tambahan: financial lines menyimpan `documentDateLocal,postedAtUtc,journalNo,journalId,lineNo,reversalOfIdentity,correctionOfIdentity,accountId,locationId`; movement deltas menyimpan `canonicalMovementOrdinal,businessDateLocal,createdAtUtc,itemId,locationId`; audit sesuai schema di atas; checkpoint grain mencatat timezone, period kind, account/item/location/counterparty dimensions.

Logical DDL minimum v1 (nama conceptual, types canonical; implementasi boleh menambah columns tetapi tidak boleh mengurangi contract):

```text
partition_rows(table_name TEXT, canonical_key_json TEXT, key_sha256 TEXT,
  partition_class TEXT, ingestion_key_json TEXT, origin_owner TEXT,
  copy_parent_sha256 TEXT NULL, row_digest TEXT)
financial_lines(canonical_key_json TEXT, journal_id TEXT, line_no INTEGER,
  account_id TEXT, location_id TEXT, document_date_local TEXT, posted_at_utc TEXT,
  journal_no TEXT, debit_minor INTEGER, credit_minor INTEGER, source_type TEXT,
  reversal_of_key_json TEXT NULL, correction_of_key_json TEXT NULL,
  lineage_json TEXT, reference_snapshot_json TEXT, row_digest TEXT)
movement_location_deltas(canonical_movement_ordinal INTEGER, canonical_key_json TEXT,
  item_id TEXT, location_id TEXT, business_date_local TEXT, created_at_utc TEXT,
  qty_delta_scaled INTEGER, cost_delta_minor INTEGER, unit_cost_minor INTEGER NULL,
  transfer_group_key TEXT NULL, lineage_json TEXT, reference_snapshot_json TEXT, row_digest TEXT)
receivable_document_facts(canonical_key_json TEXT, invoice_id TEXT, customer_id TEXT,
  location_id TEXT, document_date_local TEXT, due_date_local TEXT, status TEXT,
  original_amount_minor INTEGER, lineage_json TEXT, reference_snapshot_json TEXT, row_digest TEXT)
receivable_allocation_facts(canonical_key_json TEXT, payment_document_id TEXT, line_no INTEGER,
  invoice_id TEXT, allocation_sequence INTEGER, received_at_utc TEXT,
  amount_minor INTEGER, reversal_chain_json TEXT, lineage_json TEXT, row_digest TEXT)
opname_line_facts(canonical_key_json TEXT, session_id TEXT, line_no INTEGER, item_id TEXT,
  location_id TEXT, session_created_at_utc TEXT, counted_at_utc TEXT NULL, posted_at_utc TEXT NULL,
  highwater_ordinal INTEGER, counted_qty_scaled INTEGER NULL, book_qty_scaled INTEGER NULL,
  variance_qty_scaled INTEGER NULL, variance_amount_minor INTEGER NULL,
  lineage_json TEXT, reference_snapshot_json TEXT, row_digest TEXT)
audit_event_facts(event_sequence INTEGER, event_id TEXT, occurred_at_utc TEXT,
  ingestion_key_json TEXT, actor_id TEXT, device_id TEXT, session_id TEXT, location_id TEXT,
  action TEXT, entity_type TEXT, entity_key_json TEXT, payload_sha256 TEXT,
  predecessor_event_id TEXT NULL, predecessor_digest TEXT NULL, boundary_lineage_json TEXT,
  redaction_class TEXT, attachment_refs_json TEXT, row_digest TEXT)
reference_snapshots(reference_type TEXT, reference_key TEXT, valid_at_utc TEXT,
  snapshot_json TEXT, snapshot_digest TEXT)
baseline_states(family TEXT, grain_key_json TEXT, algorithm_version TEXT,
  artifact_id TEXT, artifact_sha256 TEXT, payload_json TEXT, state_digest TEXT)
checkpoints(family TEXT, period_kind TEXT, period_key TEXT, grain_key_json TEXT,
  payload_json TEXT, checkpoint_digest TEXT)
```

Semua `*_minor` integer minor units, `*_scaled` integer scale-6 units, digest SHA-256 lowercase hex, dan JSON canonical mengikuti §0A.4.

Matrix query→index minimum: journal keyset `(documentDateLocal desc,postedAtUtc desc,journalNo desc,journalId)`; GL `(accountId,documentDateLocal,postedAtUtc,journalNo,lineNo)`; reversal lookup identity inverse; stock card `(itemId,locationId,canonicalMovementOrdinal)`; receivable open `(customerId,status,dueDateLocal,canonicalIdentity)` plus payment allocation lineage; opname `(sessionId,lineNo)` dan movement ordinal; audit time/actor/entity/location indexes. Exact DB mendapat matrix access-path yang sama; measurement mencatat cold/warm latency, rows examined, temp B-tree/sort, memory, bytes, dan EXPLAIN.

### 0A.9 Oracle expansion dan quarantine

Test matrix wajib memakai test-id explicit. Minimum: `FB-T01` exact-owned backdated pre-only; `FB-T02` archive-owned postdated post-only/reference closure; `FB-T03` exact-`T0` per report family; `FB-T04` midnight UTC↔Asia/Jakarta; `FB-T05` rounding residual/cost conservation; `FB-T06` canonical export bytes/hash; `FB-T07` concurrent exact write during query/export; `FB-T08` active opname precedence; `FB-T09` audit chain pre/post genesis; `FB-T10` permission redaction totals; `FB-T11` artifact TOCTOU/replacement; `FB-T12` quarantine resolution rebuild; `FB-T13` original opening versus migration baseline double-count/suppression; `FB-T14` transfer pair; `FB-T15` reversal/correction exact→archive; `FB-T16` malformed timestamps. Setiap test mencatat attack, input, expected rows/totals/digests/provenance/error exact.

Quarantine state machine: `DETECTED → ACKNOWLEDGED → RESOLUTION_WRITTEN → PROJECTION_REBUILT/RESEALED → VERIFIED_AVAILABLE`. Error copy menyebut report universe, partition class/table, remediation action, dan artifact/resolution digest setelah selesai. Manifest membawa partition counts dan digest per `(table,partitionClass)`, selection counts/digests per leg, dan total deduped output sehingga auditor dapat membedakan hot exact, baseline effect, reference copy, dan archive-only.

## 1. Evidence aktual di HEAD

### 1.1 Accounting reports dan export

UI accounting menawarkan `journal`, `gl`, `trial-balance`, `income-statement`, `balance-sheet`, `cash-flow`, `cash-position`, `inventory-valuation`, dan `clearing-aging`; filter range/as-of arbitrary (`src/client/screens/admin/accounting-model.ts`). Server menerima `from`, `to`, `asOf`, `locationId`, `accountId`, dan `itemId` melalui `reportFilter` (`src/server/http.ts`).

Perilaku read model yang harus dipertahankan atau diformalisasi:

- `listJournalEntries` memfilter `document_date`, source, reversal, account/location, lalu membaca seluruh hasil sebelum pagination offset di JavaScript (`src/accounting/read-models.ts:272-367`). Ini tidak cukup untuk federation 10 tahun; contract federated harus keyset/bounded.
- `trialBalance` memakai SQL aggregate atas journal lines dalam range; `asOf` adalah alias eksplisit untuk `to` dan konflik keduanya ditolak (`src/accounting/read-models.ts:436-600`).
- `generalLedger` menghitung opening dari semua financial lines sebelum `from`, lalu running balance range dengan ordering `(document_date, posted_at, journal_no, line_no)` (`src/accounting/read-models.ts:604-648`).
- `incomeStatement` SQL aggregate exact minor per account/type (`src/accounting/read-models.ts:666-714`).
- `balanceSheet` as-of membaca semua financial lines sampai tanggal dan menjumlahkan state account ditambah current earnings (`src/accounting/read-models.ts:716-766`).
- `cashFlowReport` membaca cash-account lines dalam range dan opening dari semua cash lines sebelum `from` (`src/accounting/read-models.ts:768-803`).
- `cashBankPosition` as-of mengelompokkan semua cash lines sampai tanggal menurut account/location/bank/channel/cash session (`src/accounting/read-models.ts:805-845`).
- `clearingAging` as-of membaca seluruh lines account `1020` sampai tanggal, lalu mensimulasikan debit lots yang dikonsumsi credit secara FIFO; saldo/umur berasal dari unresolved lots, bukan net saldo saja (`src/accounting/read-models.ts:847-918`).
- `inventoryValuationReconciliation` membaca movements dan journal inventory account `1200` untuk membandingkan quantity, movement valuation, moving-average valuation, journal balance, dan difference per item/location (`src/accounting/read-models.ts:936-1112`). Di HEAD endpoint ini praktis **current-state**: parameter `asOf` tidak masuk kontrak fungsi walau UI menamai mode as-of. Bridge tidak boleh pura-pura bahwa historical as-of sudah ada; ia harus mengimplementasikan kontrak eksplisit atau menolak historical as-of secara fail-closed.

Export server authoritative saat ini baru ada untuk trial balance dan income statement (`/api/accounting/*/export`), dengan CSV minor-unit tanpa provenance federation (`src/server/report-csv.ts`). CSV stock card dan piutang aging juga tidak membawa manifest boundary.

### 1.2 Kartu stok

`getStockCard` memanggil seluruh `getItemMovements` untuk item/location, membalik order, menghitung `saldoAwal` dari semua row sebelum `from`, lalu running saldo. Filter tanggal memakai `createdAt.slice(0,10)` di JavaScript, yaitu tanggal UTC string, bukan timezone bisnis eksplisit (`src/read-models.ts:79-93`). `getItemMovements` exact authority membaca bigint `qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled`, dan sale line evidence, tetapi tetap mengambil seluruh history item sebelum filtering (`src/read-models.ts:95-175`). Endpoint read/export adalah `/api/items/:id/movements` dan `/api/items/:id/movements/export`.

Konsekuensi: untuk item fast-moving 10 tahun, bridge harus pushdown range ke projection/index dan memakai checkpoint/baseline. Tetapi compatibility timezone harus dinyatakan eksplisit: contract federated v1 memakai business timezone dari boundary manifest dan mencatat legacy UTC-date compatibility delta bila ada.

### 1.3 Piutang aging/open-items

`listOpenReceivableItems` adalah state query exact minor atas `receivable_documents` + `receivable_outstanding_projection`; default memilih semua `open`/`partial` dengan outstanding positif tanpa batas umur, dengan keyset cursor `(dueDate, invoiceId)` untuk API page (`src/receivables/read-models.ts:49-78`). `includePaid=true` mengembalikan juga state terminal. Aging days-overdue adalah arithmetic kalender exact UTC-date dari `due_date` ke `asOfDate`. Endpoint `/api/piutang/open-items/export` membaca tanpa pagination dan mengeluarkan CSV aging.

Dua fakta penting:

1. Open/partial berumur 10 tahun tetap collectible dan harus ikut state cutoff; ini dibuktikan juga di `tests/archive-cutoff-characterization.test.ts` dengan `inv-ancient-open`.
2. `getReceivableDocumentDetail` saat ini mencari satu dokumen dengan memanggil `listOpenReceivableItems(... includePaid:true)` lalu `.find`, yaitu potentially full-history scan. Federation tidak boleh mewarisi bentuk ini untuk scale production.

### 1.4 Opname variance

Opname session menyimpan `initial_movement_highwater_id`; observation menyimpan counted qty, book qty pada highwater, valuation unit cost/state; posting variance menulis adjustment movement, inventory journal bila bernilai non-zero, dan audit evidence (`src/opname/session-service.ts`, `src/opname/posting-service.ts`). Detail view menghitung/menampilkan `countedQty`, `bookQty`, `varianceQty`, `currentStock`, `unitCostMinor`, `varianceAmountMinor`, serta `totalAbsoluteVarianceMinor` sesuai permission (`src/server/opname-routes.ts`).

Historical posted opname tidak dibutuhkan untuk correctness sesi baru selama inventory baseline exact benar. Namun session active pada freeze wajib state-copy, dan trend/audit variance lintas waktu adalah report federated.

### 1.5 Backup/export/evidence

Protected backup v2 adalah encrypted signed database payload dengan manifest formatVersion 2, artifact coverage untuk external attachment bytes, catalog hash-chain, dan verification/drill controls (`src/backup/manifest.ts`, `src/backup/protected-service.ts`). Backup adalah **byte/evidence authority**, bukan query surface reporting bridge. Router tidak membaca backup encrypted/restore artifact untuk query normal.

Audit export `/api/audit/export` menghasilkan JSON rows. Setelah cutoff, audit chain exact tidak self-contained sebelum genesis; chain harus tersambung melalui archive terminal digest → exact genesis → boundary manifest → first post-cutover event, sesuai pola test characterization.

### 1.6 Skala dan performance constraints

- EM6 monolitik gagal deterministic `RangeError` pada 100k/250k sales dan heap OOM pada 500k; produksi 2,9 juta sales berada jauh di atasnya (`docs/reviews/migration-scaling-curve-2026-12.md`). Karena itu bridge dan projection builder tidak boleh memakai array/string monolitik.
- Pada fixture 100k sales/523.793 journal lines, rewrite SQL aggregation sudah menurunkan trial balance endpoint ke sekitar 1,36 detik dan income statement 0,595 detik, tetapi cost full-period tetap inheren pada scan besar (`docs/reviews/scale-revalidation-2026-12.md`).
- Kartu stok selective per item relatif sehat di fixture 100k, tetapi tidak ada license untuk membaca seluruh history item pada data 10 tahun tanpa pushdown/checkpoint.
- Piutang sudah keyset-paginated di API, tetapi export tetap full-set dan query/aggregation allocations masih berpotensi tumbuh linear.

## 2. Definisi canonical boundary

Boundary manifest v1 adalah satu-satunya authority runtime untuk:

- `T0Utc`: exact UTC inclusive boundary;
- `businessTimezone`: interpretation timezone, produksi `Asia/Jakarta` kecuali owner manifest menyatakan lain;
- `B0`: business date yang memuat `T0Utc` dalam timezone tersebut;
- `freezeInstant`, selection predicate canonical, schema/app/conversion/report/baseline algorithm versions;
- per-table ingestion key dan final highwater `H_T`;
- archive byte/semantic/row digests, exact genesis digest, partition digest, baseline input/output/exception/resolution digests;
- archive/exact/projection artifact content IDs role-labelled;
- technical/economic approvals, signing fingerprint/key epoch/witness, environment/installation identity.

Partisi fact-level mengikuti R21-01: `EXACT_ACTIVITY_COPY`, `REFERENCE_COPY`, `BASELINE_EFFECT`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED`. Partisi adalah classification migrasi; **visibility reporting** didefinisikan tambahan agar exactly-once:

1. Untuk activity/event reports, original occurrence `<T0` selalu dimiliki archive, termasuk row `BASELINE_EFFECT` dan `REFERENCE_COPY` lama. Copy reference di exact DB tidak di-emisi ulang sebagai activity.
2. Untuk activity/event reports, exact leg hanya meng-emisi `EXACT_ACTIVITY_COPY` dan post-cutover facts baru.
3. Untuk state reports pasca-cutover, exact operational DB authoritative untuk migrated live state. Archive hanya mengisi terminal archive-only state yang tidak punya canonical identity di exact.
4. `REJECT_QUARANTINED` tidak pernah silently masuk report. Bila ia berada dalam universe report, query fail dengan `REPORT_PARTITION_QUARANTINE`; bila berada di luar universe, manifest tetap mencatat digest/count-nya.
5. Setiap row yang dapat tampil mempunyai canonical identity `(sourceTable, sourceRowId)` yang stabil lintas archive/exact/projection.

## 3. Archive exact projection artifact v1

### 3.1 Bentuk artifact

Projection adalah immutable SQLite artifact terpisah, content-addressed, dibangun offline dari verified copy archive. Ia bukan writable runtime overlay dan bukan authority transaksional. Isinya exact-normalized facts plus metadata sufficient untuk independent verification.

Tabel konseptual minimum:

- `projection_meta`: format version, archive content id, boundary manifest id, conversion/report/schema versions, builder version, created-at proof, completeness status.
- `partition_rows`: `(source_table, source_rowid, partition_class, reporting_owner, ingestion_key, canonical_business_time, row_digest)` dengan PK identity.
- `movement_facts`: movement id/type/item/from/to/ref/created_at/actor/reversal/note + exact `qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled`, conversion evidence/status, source row digest.
- `movement_location_deltas`: expansion deterministic per movement untuk `(item_id, location_id, movement_id, qty_scaled, unit_cost_minor, created_at)`; transfer out/in tetap dua fakta delta bila memang ditulis sebagai dua movement rows.
- `financial_line_facts`: denormalized journal entry+line untuk reporting: document/posted ordering keys, journal id/no/source, line no/account/type/normal balance, exact debit/credit minor, location/origin/item/channel/bank/cash session/counterparty.
- `receivable_document_facts`, `receivable_payment_facts`, `receivable_allocation_facts`: exact minor state/history facts plus terminal/live lineage fields yang dibutuhkan aging/detail.
- `opname_session_facts`, `opname_line_facts`, `opname_observation_facts`, `inventory_adjustment_facts`: exact qty/cost/variance/highwater/review/posting lineage.
- `account_daily_aggregates` dan/atau checkpoint bulanan cumulative per account/location untuk opening/as-of acceleration.
- `inventory_cost_checkpoints`: qty units, costed qty units, cost sum minor units, highwater movement id, per-item company cost state plus per-location quantity/value decomposition.
- `clearing_lot_checkpoints`: unresolved debit/credit lots exact, bukan hanya saldo net.
- checkpoint digests/counts untuk independent recompute.

Semua uang memakai integer minor units, quantity memakai scaled integer scale 6, percent memakai scaled integer sesuai exact-money authority. Legacy REAL boleh ada hanya sebagai diagnostic string shortest-round-trip/evidence, tidak pernah sebagai input arithmetic router.

### 3.2 Projection manifest

Manifest projection v1 minimal memuat:

```text
formatVersion=1
environment/installation identity
boundaryManifestArtifactId + boundaryManifestSha256
archiveArtifactId + archive byte/semantic/row digests
projectionArtifactId + projection byte size/sha256
builder/builderVersion/conversionVersion/reportVersion/partitionVersion
input selection predicate, T0Utc, businessTimezone, B0, per-table highwaters
per-table input/output counts and row digest chains
partition counts/digests by class and reporting owner
checkpoint table counts/digests
completenessStatus=complete|incomplete
quarantine counts/digests
validation oracle artifact ids/digests
signature/fingerprint/witness binding bila dipakai untuk production seal
```

`completenessStatus` bukan boolean self-assertion: verifier harus dapat merecompute counts/digests dan exactly-once partition. Unknown version, missing critical field, wrong environment/installation, artifact role mismatch, basename collision, atau digest mismatch fail-closed.

### 3.3 Builder requirements

Builder wajib:

1. membuka archive dengan `openArchiveReadOnly` atau copy-on-read verified; hash-before/hash-after zero byte mutation;
2. streaming `statement.iterate()` row-major deterministic, memory bounded per batch/row, tidak membangun canonical string/array seluruh table;
3. memakai conversion semantics exact-money yang sama, tetapi tidak mengubah archive atau menjalankan migration write path produksi;
4. menulis projection dalam batch transaction kecil, lalu finalize/verify/read-only sebelum seal;
5. merecompute exactly-once partition: completeness, disjointness, no missing/unexpected/duplicate identity, conservation qty/debit/credit/value, deterministic ordering/hash;
6. menghasilkan manifest hanya setelah validation pass; corrupted artifact tidak dapat ditandai complete;
7. resume idempotent hanya melalui workspace sidecar migration/build-only yang terikat input digest. Workspace bukan artifact authority dan tidak boleh auto-delete binding mismatch.

## 4. Federation semantics exact

### 4.1 Normalisasi request

Router menormalisasi:

```text
reportType
reportFamily = ACTIVITY | POINT_IN_TIME_STATE | STATE_SET | CASE_DETAIL | EVIDENCE_EXPORT
grain = detail|summary|aggregate|export
fromBusinessDate?, toBusinessDate?, asOfBusinessDate?
filters actor-visible (location/account/item/customer/source/status/cursor/limit)
formatVersion
actor authorization scope
```

Tanggal input adalah business date inclusive. Boundary day `B0` selalu crossing untuk report grain tanggal kecuali fact mempunyai canonical timestamp yang cukup dan router dapat membuktikan semua row boundary termpartisi exactly-once tanpa ambiguity. Bila pembuktian tidak mungkin, fail `REPORT_BOUNDARY_PRECISION_REQUIRED`, bukan menebak.

Klasifikasi dasar:

- `ARCHIVE_ONLY`: seluruh universe semantik query berakhir sebelum `B0` dan tidak membutuhkan current/live exact state.
- `EXACT_ONLY`: seluruh universe semantik query mulai setelah `B0`, atau state current pasca-cutover yang authoritative di exact DB.
- `CROSSING`: universe menyentuh `B0`, melintasi kedua sisi, unbounded ke masa lalu, membutuhkan union state terminal archive + live exact, atau provenance/detail lintas boundary.

### 4.2 Exactly-once union

Untuk detail rows, union logical adalah:

```text
U = rows(archive leg) ∪ rows(exact leg)
dengan canonical identity `(sourceTable, sourceRowId)`
```

Aturan:

1. Bila identity sama muncul di dua legs, duplicate adalah corruption kecuali report family `STATE_SET` yang secara eksplisit memakai precedence exact. Dalam `STATE_SET`, exact copy authoritative dan archive copy dibuang sebelum aggregation/output.
2. Untuk activity reports, exact copy `REFERENCE_COPY` tidak dipancarkan sebagai activity; original archive occurrence yang dipakai. Jadi tidak ada dedupe implicit yang bergantung pada ordering query.
3. Ordering merge deterministic per report. Default accounting: `(documentDate, postedAt, journalNo, lineNo, sourceTable, sourceRowId)`. `sourceBoundary` bukan penentu urutan bisnis, hanya tie-breaker/provenance terakhir.
4. Row count/hash per leg dihitung setelah filter actor-scope dan sebelum pagination/export. Pagination tidak boleh mengubah filter/hash universe.
5. Semua aggregate additive dihitung per leg dengan SQL exact bigint, lalu dijumlahkan dalam bigint. Tidak ada float atau numeric legacy coercion.
6. Rasio/rounding seperti moving average dihitung ulang dari numerator/denominator exact setelah gabungan, bukan dengan merata-ratakan hasil leg.

### 4.3 Baseline/running-state continuity

Untuk running report yang mulai sebelum `T0` dan berakhir sesudahnya:

```text
opening_at_from dari archive
+ archive activity [from, T0)
+ exact activity [T0, to]
= closing/report result
```

`exact opening baseline` **tidak ditambahkan** pada bentuk ini karena archive activity sudah memuat effect pre-T0 dalam opening/activity archive.

Untuk state as-of sesudah `T0`:

```text
baseline genesis exact at T0
+ exact activity (T0, asOf]
```

Untuk state as-of sebelum `T0`: archive authoritative tanpa exact baseline. Untuk boundary day tanpa timestamp precision: `CROSSING` atau fail precision sesuai kontrak report.

### 4.4 Additive versus non-additive

- **Additive-safe:** trial balance range, income statement, journal totals, cash inflow/outflow dalam period, stock masuk/keluar totals, variance amount totals setelah grain dipilih.
- **Not additive-safe:** opening/closing/running balance, balance sheet, inventory valuation/moving average, cash position as-of, clearing aging FIFO lots, receivable outstanding/status, opname book-vs-count variance per session.
- Non-additive reports wajib memakai state oracle reconstruction. Dilarang menjumlahkan saldo akhir archive dengan saldo akhir exact atau outstanding archive dengan outstanding exact untuk identity/state yang sama.

## 5. Kontrak per report

### 5.1 Journal list/detail

- List adalah `ACTIVITY` detail/summary. Crossing merge entries berdasarkan ordering accounting.
- Pagination federated wajib keyset pada `(documentDate desc, postedAt desc, journalNo desc, journalId)`; offset HEAD tidak dipakai untuk format federated v1.
- Detail journal dibaca dari owner artifact-nya. Reversal/correction lookup harus federated: journal exact dapat mereferensikan archive journal dan sebaliknya provenance ditampilkan.
- Rows/entries membawa `sourceBoundary`, `sourceArtifactId` logical, `sourceTable`, `sourceRowId` atau nested provenance setara.

### 5.2 Trial balance

- `ACTIVITY` aggregate per account dalam range; additive-safe.
- `asOf` tetap alias `to` dengan rejection bila konflik.
- Crossing: SQL aggregate per leg per account, lalu bigint addition per account. Debit/credit total harus reconcile; bila tidak balanced, report tetap menampilkan truth dan provenance, tetapi reconciliation status `unbalanced_source_truth` bukan silently dipaksa balance.
- Archive acceleration memakai account daily/monthly aggregate yang dapat direcompute, bukan scan penuh 10 tahun setiap request.

### 5.3 General ledger

- Opening balance `from` archive/exact sesuai continuity rule.
- Crossing: archive opening before `from` + archive rows `[from,T0)` + exact rows `[T0,to]`; baseline exact tidak ditambah.
- Running order deterministic sama dengan HEAD. Detail line rows membawa source provenance.
- Oracle: closing/running tiap baris harus sama persis dengan full-history ledger oracle.

### 5.4 Income statement

- `ACTIVITY` aggregate additive per account/type dalam range. Crossing menjumlahkan debit/credit exact per account/type lalu menghitung amount sign menurut type. Sections ordering tetap account code.
- Export CSV v2 menyertakan metadata federation sebelum data rows atau sidecar manifest yang terikat export id.

### 5.5 Balance sheet

- `POINT_IN_TIME_STATE` as-of. Tidak additive lintas leg sebagai saldo final.
- as-of `<B0`: archive state penuh.
- as-of `>B0`: exact opening accounting baseline + exact journal activity sampai as-of.
- as-of `=B0`: crossing/precision-gated.
- Current earnings dihitung dari P/L lines dalam universe state yang sama; tidak boleh mencampur baseline exact dan archive activity setelah `T0` dua kali.

### 5.6 Cash flow dan cash/bank position

- Cash flow period additive untuk movement in/out, tetapi opening/closing cash adalah state continuity sesuai rule running.
- Cash/bank position as-of mengikuti point-in-time state. Dimension grouping `(account, location, bank, channel, cashSession)` harus dipertahankan; archive projection tidak boleh menghilangkan dimension walaupun nilai null/unknown.

### 5.7 Clearing aging

- Aging memerlukan unresolved FIFO lots. Baseline clearing di exact harus menyimpan lots exact per `(location, channel, bank)` pada `T0` lengkap dengan tanggal lot, remaining minor, source digest.
- as-of post-`T0`: replay exact credit/debit terhadap baseline lots, bukan membaca archive semua.
- as-of pre-`T0`: archive replay/checkpoint authoritative.
- Dilarang menggabungkan age bucket archive dan exact sebagai angka final karena satu credit exact dapat consume debit lot archive. Inilah kasus utama mengapa baseline unresolved lots wajib.

### 5.8 Inventory valuation reconciliation

Kontrak v1 harus diformalisasi:

- default tanpa `asOf` = current operational state;
- explicit `asOf` didukung sebagai point-in-time report atau, bila belum implemented, endpoint menolak explicit `asOf` dengan `REPORT_ASOF_UNSUPPORTED` alih-alih silently current;
- nilai authoritative adalah exact movement valuation, quantity, journal inventory account balance, difference/status;
- moving-average continuation memakai `qtyUnits`, `costedQtyUnits`, `costSumMinorUnits` exact. Rounded unit cost tidak cukup; golden characterization menunjukkan selisih 1 minor unit ketika baseline disimpan sebagai unit cost bulat.

Untuk post-cutover state, baseline inventory genesis adalah input. Untuk crossing detail audit, movement facts pre-`T0` membawa provenance archive, post-`T0` exact. Journal `1200` reconciliation memakai accounting continuity yang sama. Kost tetap permission-gated: actor tanpa `inventory.cost.read` melihat `cost_hidden`, bukan hash/cost surrogate.

### 5.9 Kartu stok

- `ACTIVITY` detail + running quantity.
- Input range business-date v1 memakai timezone manifest. Compatibility report harus menyebut bila ini berbeda dari HEAD UTC-date slicing pada data boundary; tidak boleh silent semantic drift.
- Transfer tetap represented as signed movement rows yang sesuai direction dan location expansion. Row provenance menunjuk archive/exact.
- Crossing continuity: opening dari archive sebelum `from`, rows archive `[from,T0)`, rows exact `[T0,to]`; baseline tidak double-count.
- SQL pushdown wajib untuk `(itemId, locationId, movementId/createdAt)`; tidak membaca seluruh history item lalu filter JS untuk federated format.
- Export v2 membawa source/provenance columns dan manifest metadata.

### 5.10 Piutang aging/open-items/exposure/detail

Piutang adalah `STATE_SET` dengan continuity khusus:

- Open/partial live state pasca-cutover dibaca dari exact operational DB tanpa batas umur. Dokumen ancient yang masih open adalah exact state karena copy-forward, walaupun original document date archive.
- `includePaid=true` adalah union state: exact/live documents + archive-only terminal documents. Dedupe canonical `invoiceId` dengan precedence exact karena exact memuat pembayaran/reversal pasca-cutover.
- Tidak ada penjumlahan outstanding lintas legs untuk identity yang sama. Total outstanding dihitung setelah dedupe.
- Aging `daysOverdue` tetap exact calendar-day arithmetic dari due date ke asOf. `asOf` pre/post menentukan authoritative reconstruction; as-of historical post-cutover tidak boleh memakai current outstanding bila payment terjadi kemudian kecuali contract memang current-aging. Bila historical projection tidak tersedia, fail `REPORT_ASOF_UNSUPPORTED` daripada misleading.
- Document/payment detail dibaca berdasarkan canonical owner/current lineage. Reversal lintas boundary harus resolve ke archive/exact dengan provenance.
- Export aging tidak boleh pagination-truncate. Ia streaming seluruh universe actor-visible dan menulis row/hash count ke manifest.

### 5.11 Opname variance

- Active sessions pada freeze adalah exact/live state. Posted/closed sessions archive-only tetap archive.
- Detail session owner ditentukan canonical identity; bila session active archive-copy lalu diposting exact, exact precedence berlaku dengan provenance bahwa observation/highwater berasal archive.
- `bookQty` dan cost pada highwater pre-cutover harus direkonstruksi dari archive/baseline evidence, bukan discan ulang tanpa index/checkpoint.
- Historical trend/variance report adalah union `CASE_DETAIL` by `(sessionId,lineId)` dengan precedence exact. `varianceQty` dan `varianceAmountMinor` exact bigint/scaled; total absolute variance dihitung setelah dedupe.
- Posting session baru pasca-cutover memakai inventory baseline/highwater exact. Tidak perlu membaca movement archive untuk correctness, tetapi provenance baseline/highwater harus tersedia untuk audit.

### 5.12 Backup, audit export, dan report export

1. **Backup:** protected backup tetap byte/evidence authority. Post-cutover backup manifest v-next atau artifact-set amendment harus mengikat `boundaryManifestArtifactId`, exact DB snapshot digest, projection artifact coverage/reference, dan archive artifact digest. Manifest backup v2 saat ini tidak punya field tersebut; desain ini tidak pura-pura bahwa coverage sudah ada.
2. Router tidak query encrypted backup. Projection artifact operational read-only adalah satu-satunya read path archive untuk reporting online.
3. **Report export:** format v2 wajib memuat cutoff/boundary timezone, classification, artifact ids/hashes per leg, conversion/report versions, row count/hash per leg, reconciliation totals, dan filter canonical. Bila CSV single-file dipakai, metadata menjadi preamble rows yang machine-parseable; bila sidecar dipakai, CSV membawa export id/hash yang resolve ke sidecar manifest. Keduanya tidak boleh optional untuk crossing.
4. **Audit export:** audit exact chain mulai dari genesis yang mereferensikan archive terminal digest. Export lintas genesis wajib federated atau fail-closed; tidak boleh tampak seolah audit history dimulai tanpa predecessor.
5. Local filesystem paths tidak masuk API/export/manifest public. Artifact identity content-addressed dan role-labelled; path hanya diagnostic internal.

## 6. API behavior

### 6.1 Response provenance JSON

Semua report JSON federated v1 menyertakan:

```json
{
  "reportProvenance": {
    "formatVersion": 1,
    "classification": "ARCHIVE_ONLY|EXACT_ONLY|CROSSING",
    "boundary": {
      "cutoffUtc": "...",
      "businessDate": "YYYY-MM-DD",
      "businessTimezone": "Asia/Jakarta",
      "boundaryManifestArtifactId": "sha256:...",
      "boundaryManifestSha256": "..."
    },
    "legs": [
      {
        "sourceBoundary": "archive|exact",
        "artifactId": "sha256:...",
        "artifactSha256": "...",
        "rowCount": 0,
        "rowsSha256": "...",
        "aggregateTotalsMinor": {},
        "querySha256": "..."
      }
    ],
    "reconciliation": {
      "status": "passed",
      "rowIdentityStatus": "exactly_once",
      "baselineApplied": false
    }
  }
}
```

Detail rows minimal membawa `sourceBoundary`, `sourceTable`, `sourceRowId`. Artifact id dapat berada di level leg untuk menghindari payload besar, tetapi setiap row harus dapat dimap secara deterministic ke leg-nya.

### 6.2 Fail-closed errors

Error machine-readable memakai envelope API existing, dengan kode berikut:

| kode | HTTP | kapan |
|---|---:|---|
| `REPORT_BOUNDARY_MANIFEST_INVALID` | 409 | manifest missing/unknown version/wrong environment/tampered/untrusted |
| `REPORT_ARCHIVE_UNSEALED` | 409 | archive belum sealed/hash-before-after mismatch/read-only drill tidak pass |
| `REPORT_PROJECTION_INCOMPLETE` | 409 | projection missing/corrupt/stale/incomplete untuk archive/crossing query |
| `REPORT_PARTITION_INVALID` | 409 | partition overlap/gap/quarantine dalam universe |
| `REPORT_BOUNDARY_PRECISION_REQUIRED` | 422 | input date-grain tidak cukup untuk boundary day dan exact timestamp tidak tersedia |
| `REPORT_ASOF_UNSUPPORTED` | 422 | explicit historical as-of belum punya projection/state reconstruction |
| `REPORT_FEDERATED_FORMAT_REQUIRED` | 422 | export/UI lama tidak dapat menyatakan provenance yang wajib |
| `REPORT_PROVENANCE_HASH_MISMATCH` | 409 | output leg hash tidak reconcile saat streaming/export |

Exact-only post-boundary query boleh tetap dilayani bila boundary manifest valid tetapi projection belum selesai, selama classifier dapat membuktikan tidak membutuhkan archive. Archive-only/crossing query tetap fail. Bila manifest sendiri invalid, semua federated report fail karena classification tidak authoritative.

### 6.3 Permissions dan redaction

Authorization tetap server-owned seperti HEAD. Provenance tidak melewatkan cost, book qty blind opname, customer/policy detail, atau audit/attachment bytes kepada actor yang tidak berhak. Artifact hash/content id bukan substitute permission. Actor dengan partial location scope hanya melihat rows/locations yang sah; aggregate per leg dihitung setelah scope filter agar totals tidak membocorkan lokasi lain.

## 7. UI behavior

1. Report header menampilkan badge `Archive`, `Exact`, atau `Crossing`, cutoff business date, timezone, dan status reconciliation. Copy harus sederhana: “Laporan ini menggabungkan arsip tersegel dan data exact pasca-cutover.”
2. Detail rows menampilkan label sumber `Arsip`/`Exact` atau tooltip provenance. Label tidak menggantikan format angka existing.
3. Boundary day diberi penanda khusus; bila precision error terjadi UI menampilkan alasan dan tindakan aman (pilih range sebelum/sesudah boundary atau minta operator menyelesaikan projection), bukan spinner tanpa akhir.
4. Export crossing menampilkan status manifest/provenance sebelum download. Export yang fail-closed tidak menghasilkan file partial.
5. Inventory valuation explicit historical as-of harus disabled/ditolak jelas sampai state reconstruction tersedia; current valuation tetap tersedia sesuai permission.
6. Tidak ada indikator hijau “exact” global bila reconciliation hanya sebagian atau provenance missing.

## 8. Performance dan index strategy

### 8.1 Prinsip scale

- Archive projection build boleh linear terhadap 10 tahun data karena offline satu kali; query online tidak boleh linear terhadap seluruh 10 tahun bila grain/index/checkpoint memungkinkan lebih kecil.
- Runtime memory router O(page size + satu row/aggregate state), bukan O(total result). Export streaming per row/chunk. Builder memory O(batch), disk linear.
- SQL aggregate pushdown wajib. JavaScript hanya merge deterministic, sign/rounding domain, dan formatting.
- Federation tidak boleh menjalankan raw `UNION` besar lalu filter/sort di memory. Setiap leg memakai selective index dan hasil digabung pada grain final.

### 8.2 Index minimum projection artifact

Karena projection artifact offline dan query shape fixed, index berikut adalah bagian format v1:

```text
partition_rows(source_table, source_rowid)
partition_rows(reporting_owner, canonical_business_time, source_table, source_rowid)
movement_facts(item_id, id)
movement_facts(created_at, id)
movement_facts(ref_id, id)
movement_location_deltas(item_id, location_id, id)
movement_location_deltas(item_id, location_id, business_date, id)
financial_line_facts(document_date, account_id, location_id, journal_no, line_no)
financial_line_facts(account_id, document_date, journal_no, line_no)
financial_line_facts(location_id, document_date, journal_no, line_no)
financial_line_facts(item_id, location_id, document_date) WHERE item_id IS NOT NULL
financial_line_facts(payment_channel_code, bank_id, document_date)
financial_line_facts(journal_id, line_no)
receivable_document_facts(due_date, invoice_id)
receivable_document_facts(origin_location_id, due_date, invoice_id)
receivable_document_facts(customer_id, due_date, invoice_id)
receivable_allocation_facts(receivable_id, payment_document_id, line_no)
opname_session_facts(location_id, created_at, session_id)
opname_line_facts(item_id, session_id, line_no)
inventory_adjustment_facts(item_id, location_id, created_at)
```

Checkpoint tables memakai PK grain mereka. Exact operational DB tidak otomatis mendapat semua index ini; perubahan index hot DB hanya boleh setelah EXPLAIN regression pada implementation lane, mengikuti disiplin lane performance existing.

### 8.3 Checkpoint/acceleration

- Accounting opening/as-of memakai cumulative account checkpoints bulanan + scan maksimum sisa periode. Checksum checkpoint harus reconcile ke financial line facts.
- Inventory cost/qty memakai `inventory_cost_checkpoints` pada boundary dan optional month-end checkpoints. Cost state menyimpan numerator/denominator exact (`costSumMinorUnits`, `costedQtyUnits`), bukan rounded average.
- Clearing aging memakai unresolved lot checkpoint pada boundary; replay hanya delta exact setelah boundary untuk post-cutover state.
- Stock summary hot exact tetap memakai projection transaksional operational; bridge tidak menghitung stock current dengan membaca archive kecuali audit/historical as-of.
- Piutang current open items tetap memakai `receivable_outstanding_projection`; archive terminal states di-index pada projection. Export streaming tidak membangun array full result.

### 8.4 Measurement gates implementation

Implementation lane wajib menyimpan evidence, bukan klaim ad-hoc:

1. EXPLAIN QUERY PLAN untuk setiap federated query family pada fixture multi-tahun.
2. Row counts archive/exact/projection dan bytes artifact.
3. Builder wall time, peak memory, batch count, disk workspace/projection.
4. Endpoint/read-model latency distribution warm/cold pada fixture yang sama.
5. Scale rehearsal pada copy produksi bila WS-04 tersedia; sebelum itu tidak ada klaim production performance GO.
6. Regression guard: tidak ada `.all()` tak terbatas di path build/router/export untuk facts besar; pagination/export streaming teruji.

## 9. Test oracle exact-reporting

### 9.1 Full-history oracle

Oracle kebenaran `O` adalah evaluator full-history/full-conversion yang independen dari router federated. Untuk fixture kecil/menengah, oracle dapat menjalankan full conversion logical atau membaca seluruh facts tanpa cutoff. Untuk production copy, oracle formal adalah recompute independent berbasis archive penuh + boundary/baseline artifacts; tidak boleh memakai kode produksi router yang sama sebagai satu-satunya pembanding.

Untuk setiap normalized request `Q`:

```text
federated(Q) == oracle_full_history(Q)
```

yang dibandingkan meliputi nilai exact, ordering, totals, running balances, state/status, row identity set, dan provenance expected. UI formatting tidak menjadi oracle correctness kecuali snapshot UI eksplisit.

### 9.2 Fixture wajib

Fixture multi-tahun minimal berisi:

1. minimal tiga tahun data, termasuk invoice open berumur >2 tahun dan paid/cancelled archive-only;
2. rows exact pada `T0`, sebelum/sesudah boundary dalam satu business date, backdated post-freeze, postdated, malformed timestamp quarantine, dan highwater overlap attempt;
3. inventory purchase/sale/transfer/adjustment dengan cost berubah, depleted-to-zero, unvalued-negative exception, dan rounded-unit-cost trap dari `tests/archive-cutoff-characterization.test.ts`;
4. transfer pasangan out/in dengan `ref_id` sama;
5. clearing debit lot archive yang dikonsumsi credit exact setelah cutover;
6. cash sessions dan journal reversal/correction lintas boundary;
7. opname posted archive, active saat freeze lalu posted exact, dan session baru exact;
8. piutang partial payment sebelum/sesudah boundary, reversal payment exact untuk invoice archive, opening-balance receivable linkage;
9. permissions: actor company-wide, scoped location, cost-hidden, blind opname reviewer/non-reviewer;
10. archive/projection tampering fixtures: one-byte corruption, missing chunk/table, wrong environment, duplicate row identity, gap row identity, stale manifest, unsigned/incomplete projection.

### 9.3 Assertion minimum

- row identity diff: `missing=[]`, `unexpected=[]`, `duplicate=[]`; ini mengikuti oracle characterization yang sudah ada.
- conservation qty/debit/credit/value antara source archive, partition, projection, exact baseline+activity.
- baseline continuity: baseline + post rows == full-history final state; rounded baseline divergence terdeteksi.
- crossing GL/stock card/inventory valuation/trial balance/income statement/clearing aging/piutang aging/export reconcile exact ke oracle.
- pre-only dan post-only benar serta classification sesuai.
- detail provenance visible dan map ke leg manifest.
- corruption/tamper cases fail dengan kode mesin yang benar sebelum rows dikembalikan; export tidak meninggalkan partial artifact yang tampak valid.
- backup/audit chain validation membuktikan archive terminal digest → exact genesis → boundary manifest → first post-cutover event.

## 10. Implementation slices yang disarankan

WS-03e implementation harus serial dan TDD. Urutan aman:

1. Canonical report request/provenance/error contract + fixture oracle read-only.
2. Archive read-only access dan projection builder streaming untuk movements/financial lines.
3. Partition/visibility verifier exactly-once.
4. Federated accounting core: trial balance, GL, income statement, balance sheet/cash/clearing.
5. Federated inventory valuation/stock card/opname state reconstruction.
6. Federated piutang state-set/document detail/export.
7. Export provenance v2, audit/backup manifest integration design-to-implementation.
8. Performance checkpoints/index evidence dan scale rehearsal.

Workstream ini melengkapi, tidak menggantikan, parent security lane `lane-prompts/post-migration/19-cutoff-security-implementation.md` yang juga menyebut federated bridge sebagai Workstream D. Prompt turunan `lane-prompts/post-migration/19-federated-reporting-bridge.md` adalah dispatch fokus WS-03e; nomor tersebut mengikuti instruksi owner dan bukan renumbering resmi program.

## 11. Out of scope / non-goals desain ini

- Tidak membuka freeze implementation dan tidak mengubah kode produksi.
- Tidak memutuskan final cutoff selain boundary semantics; cutoff operasional awal tetap 14 hari sesuai program/hardening.
- Tidak menyatakan production migration GO.
- Tidak merancang ulang backup encryption/signing v2 secara keseluruhan; hanya menetapkan integration boundary yang wajib ditambahkan sebelum GO.
- Tidak menghapus kebutuhan WS-01 lane-11 cost fix, WS-02 EM6 streaming, WS-03a–d, WS-04 rehearsal production copy, atau WS-05 runbook final.

## 12. Acceptance design gate

Desain ini dianggap cukup untuk implementation planning bila owner/pelaksana dapat menjawab “ya” untuk semua berikut:

1. Union/federation exactly-once punya aturan canonical untuk activity, point-in-time state, state-set piutang, dan case-detail opname.
2. Baseline tidak pernah activity dan continuity running/as-of dinyatakan eksplisit.
3. Fail-closed boundary/projection/partition/precision/snapshot/export punya error machine-readable dan atomic.
4. API, export, backup/audit, provenance, permission, dan UI behavior tidak ambiguous.
5. Performance strategy menggunakan projection offline, index, checkpoint, streaming, pushdown, dan measurement evidence yang sesuai 2,9 juta sales/10 tahun.
6. Test oracle full-history plus matrix attack R2 negative/tamper/concurrency/export-byte cukup untuk membuktikan exact reporting tanpa mengklaim production GO.
