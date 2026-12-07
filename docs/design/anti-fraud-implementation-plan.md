# `anti-fraud` Implementation Plan

> **For agentic workers:** dokumen ini adalah executable implementation plan, bukan izin implementasi. Gunakan `executing-plans` hanya setelah Patrick/owner eksplisit memberi izin execution dan gate blocking ditutup. Semua nomor migration di dokumen ini **lane-local/provisional** dan wajib di-renumber orchestrator saat integrasi.

**Goal:** membangun deteksi anti-fraud V1 yang deterministik, offline, exact, immutable, permissioned, dan audit-covered sehingga owner/supervisor dapat menelusuri anomali ke source documents tanpa detector pernah mengubah dokumen finansial atau stok.

**Architecture:** schema fraud additive di atas schema v15; instrumentasi producer atomic untuk evidence snapshot/audit yang required; scanner read-only memproyeksikan facts menjadi findings/checkpoints melalui write transaction terpisah yang hanya menyentuh fraud tables/audit. Rules adalah pure deterministic functions. HTTP/API, permission registry, digest/health, dan owner backoffice dibuat setelah rule core hijau.

**Tech stack:** Node.js TypeScript, SQLite `node:sqlite`, bigint exact values (`src/lib/exact-values.ts`, `src/lib/exact-number.ts`), React/Vite client, `node:test`, browser QA harness existing. Tidak ada dependency baru.

**Source spec:** `docs/design/anti-fraud-implementation-spec.md`

## 1. Sumber otoritas, precedence, dan baseline

### 1.1 Sumber yang dipakai

| Dokumen/kode | Peran dalam plan ini |
|---|---|
| `docs/design/anti-fraud-implementation-spec.md` | Spec utama AF-00–AF-07, shared detection contract, thresholds proposal, access/audit/retention, owner gates AF-G1–AF-G9. |
| `docs/design/threat-model-anti-fraud.md` | Risk coverage AC-01–AC-17, trust boundaries, decision points D1–D22, control principles. Metadata file masih draft; plan tidak mengubah status itu. |
| `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` | Owner decision final untuk canonical numeric scale, conservative control floor, sequencing/serialisasi, lane-local migration numbering. |
| `docs/design/receivables-core-implementation-plan.md` | Format reference untuk task serial, checkpoints, owner gates, migration warning, acceptance mapping. |
| `src/lib/exact-number.ts` | Decimal/rational exact arithmetic untuk membaca legacy finite numeric evidence dan perhitungan unrounded. |
| `src/lib/exact-values.ts` | Canonical `MoneyMinor` scale 2, `Quantity` scale 6, `PercentRate` scale 6, parser/formatter/rounding explicit half-up. |
| `src/lib/sqlite-bigint.ts` | SQLite bigint read guard untuk kolom exact `INTEGER`. |
| `src/db/schema.ts` + migration files v1–v15 | Current schema authority. Current `SCHEMA_VERSION` adalah **15**. |
| `src/payments.ts`, `src/posting.ts`, `src/transfers.ts` | Producer/reference paths untuk sale/payment/drawer/inventory facts; evidence/audit atomik ditambahkan terutama di `payments.ts`/`posting.ts`, sedangkan transfer tetap read-only detector input kecuali spec lane lain mengubah workflow. |
| `src/identity/{authorization,approvals,audit,permission-registry}.ts` | Permission enforcement, approval lifecycle, audit writer/read/redaction/hash contract, registry coverage. |
| `src/server/http.ts` | Route/actor/device/network context integration. |
| `src/backup/*` dan schema v11 continuity tables | Existing local backup/restore-prepare evidence; bukan external authenticated continuity proof. |

### 1.2 Resolusi tension baseline

1. Spec anti-fraud ditulis dengan evidence date schema v6, tetapi baseline aktual branch ini adalah schema **v15** (`MIGRATION_0015` attachment). Implementation tidak boleh menurunkan baseline. Test migration wajib upgrade v15 → lane-local v16.
2. Schema v14 sudah menambahkan `sale_documents.total_tendered_minor`, `total_financed_minor`, `change_minor`, serta receivables facts. Detector memakai exact columns ini bila ada untuk rows pasca-v14; rows lama tanpa exact columns tetap memakai adapter legacy read-only dan coverage label yang jujur.
3. Keberadaan receivables/attachment tables di v15 **tidak** mengaktifkan deferred AC-04/05/06/17. Tidak ada credit aging, refund/no-reference return, bank matching, atau attachment-proof fraud detector di V1 kecuali source/control lane masing-masing memenuhi activation contract dan owner menutup gate terkait.
4. Spec menyebut new policy monetary values sebagai integer rupiah decimal strings. ADR 0014 menetapkan canonical money minor scale 2 untuk kontrak `*Minor` baru. Resolusi plan: input policy manusia/spec divalidasi sebagai integer rupiah decimal string, lalu dinormalisasi sekali ke `MoneyMinor` scale 2. Storage/SQLite canonical memakai `*_minor INTEGER`; API/canonical JSON memakai decimal integer string minor units. Tidak ada factor-100 implisit di luar adapter bernama eksplisit.
5. Existing legacy sale/movement/cash fields masih `REAL` atau numeric major-rupiah. Detector tidak menulis/migrasi ulang facts tersebut. Ia membacanya sebagai evidence legacy melalui adapter decimal exact dan menandai coverage/validity. Semua kolom fraud baru yang menyimpan money/qty/percent memakai scale canonical ADR 0014.
6. `payment_allocations` sale tetap tender claim immutable. Receivables payment documents v14 adalah facts berbeda; AF-05 V1 hanya report unverified non-cash sale claims sesuai spec, bukan settlement/custody/receivable reconciliation.
7. Backup schema v11 berisi local inventory/copy/verification/restore-prepare markers, tetapi belum authenticated external continuity anchor/generation proof. AF-06 local integrity scan boleh dibangun; external continuity adapter hanya interface gated, tidak dummy activation.
8. Reminder outbox v10 memakai `REAL` legacy dan domain piutang. Anti-fraud tidak memakai outbox itu untuk digest, notifikasi, atau delivery. Digest anti-fraud V1 adalah local read model; tidak ada Telegram/email/WhatsApp/push.
9. Audit writer hash adalah hash atas stored `before_json`/`after_json` text; AF-06 memverifikasi hash itu exactly, bukan canonicalizing ulang JSON dan bukan mengklaim tamper-proof chain.
10. Build order dari spec tetap: evidence projection → findings/policy/access → drawer/sale/stock/security/non-cash reports → integrity scan → gated continuity adapter. UI menunggu backend read models stabil.

## 2. Global constraints

Setiap task mengikat constraints berikut walau tidak diulang verbatim:

- Detection rule engine **strictly read-only terhadap facts**: hanya SELECT dari financial/inventory/identity/audit/source tables. Ia tidak pernah INSERT/UPDATE/DELETE sale documents, movements, payment allocations/tenders, receivables, cash sessions, approvals, journals, customers, items, locations, auth facts, attachment facts, atau outbox business facts.
- Satu-satunya writes scanner adalah `fraud_scan_runs`, `fraud_checkpoints`, `fraud_findings`, `fraud_finding_sources`, dan audit events yang required. Writes ini dilakukan lewat port terpisah dan transaction pendek; scanner tidak menerima domain write services.
- Required producer evidence/audit inserts di `src/payments.ts`/`src/posting.ts` berada dalam transaction bisnis asal dan rollback bersama posting. Itu instrumentasi accountability, bukan detector mutation.
- Tidak ada money `REAL` atau float arithmetic baru. Money baru memakai `MoneyMinor` scale 2/bigint domain, SQLite `INTEGER`, dan decimal integer string di API/canonical JSON. Quantity scale 6; percent/rate fractional scale 6.
- Legacy numeric evidence dibaca exact sebagai decimal evidence. Non-finite, negative invalid, precision tidak representable, atau conflict exact/legacy menghasilkan validation failure/coverage unavailable sesuai context; tidak pernah di-coerce diam-diam menjadi nol.
- Aggregate money/qty/percent memakai exact decimal/rational unrounded products; percentage comparisons memakai cross multiplication. Final rupiah display/threshold rounding hanya explicit half-up di boundary yang didokumentasikan.
- Findings adalah evidence for review, never proof of intent. Tidak ada automatic reversal, cancellation, stock correction, approval consume, journal posting, bank verification, account suspension, drawer close, atau business block karena threshold fraud.
- Facts business dan fraud evidence immutable setelah written. Review append-only; policy activation memakai immutable version + singleton pointer atomik. Tidak ada rewrite history.
- Permission enforcement server-side. UI hanya affordance. Semua route/internal scan/job masuk permission registry; fraud keys tidak memberi `audit.read`, HPP/cost, approval, export, atau domain source access implisit.
- Mutations HTTP require CSRF. Denied source drill-down non-enumerating. Scope/location filtering terjadi sebelum aggregate response.
- Audit write failure pada policy/review/finding mutation rolls back mutation itu. Read self-audit mengikuti existing audit service semantics tanpa recursive fraud alerts.
- Implementation runtime/schema serial. Docs-only review/research boleh paralel. Jika owner nanti mengizinkan implementation subagents, hanya satu writing implementation subagent per task pada satu waktu.
- TDD red-green-refactor tanpa exception. Setiap task memiliki negative tests eksplisit. Focused tests dulu, lalu `npm run verify`; UI/browser acceptance juga memakai browser harness yang tersedia.
- Tidak ada production/pilot-readiness claim sampai owner gates blocking ditutup dan evidence lengkap dipetakan.

## 3. Dependency graph

```text
ADR 0014 numeric/serial decisions (accepted)
  │
  ▼
T1 schema fraud v16 lane-local
  ├─ fraud policy/finding/review/checkpoint/evidence tables
  └─ closed cash-session protection + immutable triggers
  │
  ▼
T2 exact evidence + policy primitives
  ├─ legacy read-only numeric adapters
  ├─ MoneyMinor/Quantity/PercentRate canonical contracts
  └─ rule input/output types
  │
  ▼
T3 producer atomic evidence + required domain audit
  ├─ sale line/payment snapshot evidence
  ├─ drawer close exact snapshot audit
  └─ sale/adjust/reversal domain audit events
  │
  ▼
T4 scanner/checkpoint/read-only fact reader core
  ├─ chunked scan, high-water IDs, stable dedup
  ├─ multi-process safe persistence contract
  └─ stale/failed health state
  │
  ├─ T5 AF-01 cash variance/session duration
  ├─ T6 AF-02 discount/override/posting-margin
  ├─ T7 AF-03 inventory corrections
  ├─ T8 AF-04 security/sensitive changes
  ├─ T9 AF-05 non-cash claims report
  └─ T10 AF-06 integrity/local continuity evidence
  │
  ▼
T11 policy lifecycle + review lifecycle service
  │
  ▼
T12 HTTP/API permission registry + permission-filtered read models
  │
  ▼
T13 scheduler/manual scan/digest/health/concurrency hardening
  │
  ▼
T14 owner backoffice investigation UI
  │
  ▼
T15 browser evidence, load/concurrency acceptance, final matrix
```

T5–T10 diperlihatkan sebagai cabang logical, tetapi execution tetap serial dalam urutan nomor task karena mereka berbagi scanner, checkpoint, schema, fixtures, dan verification surface.

## 4. Provisional migration numbering

> **WARNING — lane-local/non-final:** nomor berikut valid hanya di branch implementation anti-fraud. Orchestrator wajib renumber terhadap `main` saat integration. Lane tidak boleh merge/push/deploy dengan asumsi nomor ini final. Jika exact-money/refund/stock-opname/backup/attachment lane menambah migration lebih dulu, semua referensi v16+ di bawah berubah tanpa mengubah semantics.

| Lane-local version | Owner lane | Isi | Status |
|---|---|---|---|
| v16 | anti-fraud | `MIGRATION_0016` foundation anti-fraud: policy/evidence/scan/finding/review/checkpoint tables, immutable triggers, indexes, closed-session protection | Planned, non-final |
| v17+ | orchestrator/integration-only | Hanya bila integration lane lain memaksa split compatibility/fixup. Tidak boleh diasumsikan oleh task anti-fraud. | Reserved, non-final |

### 4.1 Isi exact v16 yang direncanakan

`src/db/fraud-migration.ts` harus memuat satu migration atomic additive yang:

1. Membuat `fraud_policy_versions` immutable: `id`, `version UNIQUE`, `status draft|preview|active|superseded|disabled`, `effective_at`, `author_user_id`, `reason`, `rules_json` valid JSON, `rules_hash`, `owner_decision_ref`, `activation_audit_id`, `created_at`. Perubahan policy adalah version baru, bukan rewrite.
2. Membuat `fraud_policy_active` singleton pointer (`id=1`, `policy_version_id`, `activated_at`, `activated_by_user_id`, `activation_audit_id`) yang hanya berubah atomik bersama audit activation.
3. Membuat append-only `fraud_sale_line_evidence`: `movement_id PRIMARY KEY REFERENCES movements(id)`, `sale_ref`, `item_id`, `qty_units` scale 6 sebagai quantity sale positive canonical (bukan signed inventory delta), `list_unit_price_minor`, `unit_price_minor`, `discount_percent_units` scale 6 dalam range 0..100%, `unit_cost_minor` nullable, `evidence_schema_version`, `created_at`. Tidak ada kolom money/qty/percent REAL baru.
4. Membuat append-only `fraud_sale_payment_evidence`: `allocation_id PRIMARY KEY REFERENCES payment_allocations(id)`, `sale_ref`, `channel_code`, `bank_id`, `amount_minor`, `posted_requires_bank`, `posted_affects_cash_drawer`, `evidence_schema_version`, `created_at`.
5. Membuat immutable triggers UPDATE/DELETE untuk kedua evidence tables, `fraud_policy_versions`, `fraud_findings`, `fraud_finding_sources`, dan `fraud_finding_reviews`. `fraud_scan_runs` hanya transisi `running→complete|failed`; completed rows tidak rewrite. `fraud_checkpoints` hanya CAS advance.
6. Membuat `fraud_scan_runs`: id, policy/rule version, trigger `startup|scheduled|manual|catchup|historical`, status `running|complete|failed`, started/completed, high-water integer columns untuk audit/movement/payment allocation/cash session plus bounded JSON untuk non-integer refs, coverage `complete|partial|unavailable`, error summary, `generation_id` default `unanchored-baseline`.
7. Membuat `fraud_checkpoints`: checkpoint key, rule/version/generation, high-water fields, last successful scan run, updated_at. Timestamp-only cursor dilarang.
8. Membuat `fraud_findings`: id, rule/version/policy, severity `warning|critical`, coverage, scope location/actor/device, window start/end, observed/threshold value text+kind, optional `observed_money_minor`, `threshold_money_minor`, `observed_quantity_units`, `threshold_quantity_units`, `observed_percent_units`, `threshold_percent_units`, first observed/detected timestamps, `dedup_key UNIQUE`, generation, scan run. Count/timestamp/non-scalar kinds tetap exact canonical text dengan kind yang jelas, tidak binary float.
9. Membuat `fraud_finding_sources` composite key `(finding_id,source_type,source_id,source_generation)` plus source role/created_at. `source_id` canonical text; source type menentukan interpretasi. Tidak ada credentials, full payload, atau unbounded JSON.
10. Membuat `fraud_finding_reviews` append-only: id, finding, previous review, disposition `acknowledged|investigating|explained|escalated`, reason 1..500, reviewer user/session/device, reviewed_at, audit_event_id. Latest review derived; tidak overwrite evidence.
11. Membuat indexes untuk dedup/cursor/queue: findings `(detected_at,id)`, `(severity,detected_at)`, `(rule_id,scope_location_id,detected_at)`, sources `(source_type,source_id)`, reviews `(finding_id,reviewed_at,id)`, scan runs `(status,started_at)`, checkpoints `(rule_id,rule_version,generation_id)`.
12. Menambah closed-session protection pada `cash_sessions`: update dibolehkan hanya untuk transisi open→closed atomik yang mengisi seluruh closure fields; setelah `closed_at` non-null semua UPDATE/DELETE business fields ditolak. Identical idempotent retry readback tidak memerlukan update kedua. Trigger tidak boleh memaksa redesign open session.
13. Memastikan migration upgrade dari schema v15 berjalan dalam transaction migration existing; failure tidak setengah terapan dan `PRAGMA user_version` tidak maju.
14. Tidak membuat tabel external continuity dummy, export/outbox fraud, ML score, attachment fraud, refund/credit fraud, atau financial correction table.

### 4.2 Instruksi renumbering orchestrator

Saat integration: baca latest migration di `main`; jika v16 sudah dipakai, rename `MIGRATION_0016` ke nomor bebas berikutnya, update import/registrasi di `src/db/schema.ts`, update helper/user_version/tests/report. Jangan mengedit migration yang sudah integrated; perbaikan setelah integration harus migration additive berikutnya. Jangan membiarkan dua lane runtime/schema aktif bersamaan. Semua references v16 dalam plan ini provisional; semantics tables/constraints lebih authoritative daripada nomor.

## 5. Integration boundaries

### 5.1 Exact-money dan legacy numeric evidence

- Fraud consume `parseExactDecimal`, arithmetic decimal/rational dari `src/lib/exact-number.ts`, serta canonical types/parser/formatter/exact converters dari `src/lib/exact-values.ts`. `roundHalfUpToMinorUnits`, `multiplyMoneyMinorByQuantity`, dan `applyPercentToMoneyMinor` hanya boleh dipakai untuk output yang spec/producer memang mensyaratkan rounding half-up eksplisit; detector comparison/aggregation AF-01–AF-06 memakai ExactDecimal/ExactRatio unrounded dan cross multiplication. Tidak menulis numeric engine paralel.
- Tambahkan wrapper tipis `src/fraud/exact-evidence.ts`: `legacyMajorRupiahEvidenceToMoneyMinor`, `legacyQuantityEvidenceToQuantity`, `legacyPercentEvidenceToPercentRate`, dan `readSqliteBigIntExact` memakai `exactSqliteBigInt`.
- Adapter legacy hanya untuk read evidence. Input `exactInput` pasca exact-money/receivables seam lebih authoritative; conflict exact vs legacy ditolak pada producer instrumentation, bukan diam-diam dipilih.
- Money major-rupiah legacy dikonversi exact decimal ke minor scale 2 memakai exact representation check (`moneyMinorFromExactDecimal`/equivalent wrapper), bukan `rupiahToMinorUnits` yang rounding. Nilai tidak finite, tidak representable tepat di scale 2, atau negative di field non-negative menghasilkan producer validation failure untuk rows baru atau coverage/invariant evidence untuk rows lama.
- Quantity/percent dengan precision lebih dari scale 6 tidak dibulatkan diam-diam. Producer baru menolak; legacy scan memberi coverage partial/unavailable atau AF-06 invariant finding sesuai rule.

### 5.2 Producer posting/payment/inventory

- Evidence sale line/payment insert di transaction yang sama dengan sale document/movements/payment allocations. Failure insert evidence rollback posting karena accountability evidence wajib.
- Snapshot list price berasal dari item price yang sama yang dipakai sale policy/posting di transaction itu. Jangan membaca ulang master setelah commit untuk menilai historical override.
- Snapshot payment channel flags berasal dari `payment_channels` row yang dipakai posting tender saat commit. Jangan memakai current mutable metadata untuk history pasca-evidence.
- Audit domain `sale.document.posted`, `inventory.adjust.posted`, `inventory.reversal.posted`, dan `drawer.session.closed` ditulis atomically di domain paths, bukan hanya HTTP. Replay idempotent tidak emit event bisnis kedua.
- Detector tidak mengimpor/menjalankan mutation services dari `payments.ts`, `posting.ts`, atau `transfers.ts`; dependency direction adalah producer → evidence schema, scanner → read-only SQL rows.

### 5.3 Permissions, approvals, audit

- NEW permission keys: `fraud.read`, `fraud.review`, `fraud.policy.manage`. Semuanya password-session only dan tidak masuk `PIN_SESSION_ALLOWED_KEYS`.
- `fraud.review` dan `fraud.policy.manage` remote-restricted dan memerlukan `remote.admin` bila remote. `fraud.read` remote-readable untuk redacted queue sesuai spec, tetapi tidak membuka raw audit/HPP/export/source forbidden.
- Location-required keys mencakup `fraud.read` dan `fraud.review` untuk scoped surfaces; global security findings memerlukan owner/all-location context plus `audit.read` sesuai spec.
- Registry internal surfaces minimal mengikuti naming existing: category `system-process`, surface `process:fraud.scanner`, permission null, fixed principal `system:fraud-detector`; `domain:fraud.review` permission `fraud.review`; `domain:fraud.policy.manage` permission `fraud.policy.manage`; `read-model:fraud.source-redaction` permission `fraud.read` dengan conditional re-check per source permission. Background audit memakai null human actor plus principal ini dalam bounded payload; principal tidak pernah menjadi fabricated human session dan tidak dapat menulis approvals/business ledgers.
- Approval lifecycle existing tidak dipakai untuk dismiss finding. Review/acknowledgment bukan business approval. Approved sale tetap detectable.
- Audit actions: `fraud.read`, `fraud.review`, `fraud.policy.change`, `fraud.finding.created`, `fraud.scan.failed`, `fraud.scan.requested`. Payload bounded, no credentials/codes/session tokens/CSRF/idempotency secret strings. Read self-audit commits separately before returning data mengikuti existing audit semantics. AF-04 excludes `fraud.*`, `audit.read`, scans, dan ordinary report reads agar tidak self-amplify.

### 5.4 Backup/continuity

- AF-06 V1 local scan memakai generation default `unanchored-baseline` dan tidak mengklaim restore-proof.
- External continuity adapter hanya definisi input kontrak: installation id, authenticated backup id/hash/provenance, external pre-restore high-water anchors, post-restore generation, actor/device/reason/time, retained evidence location, security invalidation outcome.
- Adapter tidak perform restore/replay approvals dan tidak mengaktifkan continuity claim sebelum backup lane + AF-G6. Missing/untrusted marker = `continuity_unknown`.
- Namespace generation pada findings/checkpoints harus siap reset/rebuild safely, tetapi tidak ada dummy table atau fake anchor.

### 5.5 Receivables, attachments, accounting, outbox

- Receivables facts v14 boleh menjadi drill-down source hanya bila existing permission `piutang.read` dan exact read models sudah tersedia, tetapi V1 tidak menambah credit-aging/payment-fraud rules.
- Attachments v15 tidak dianggap proof of payment. Tidak ada `missing_attachment`, `matched`, `not_found`, atau reused-proof claim.
- Accounting journal IDs dapat menjadi optional enrichment read-only bila source links valid; findings tidak FK ke journal dan tidak membuat journal/correction/clearing.
- Receivable reminder outbox tidak dipakai. Tidak ada fraud notification outbox/delivery V1.
- UI/source drill-down permission recheck independent: movement `inventory.movement.read`, drawer `drawer.read`, bank labels `payment.bank.read`, audit `audit.read`, approval `approval.read`, cost/HPP `inventory.cost.read`, receivables `piutang.read` bila relevant.

## 6. Serial versus paralel

### Wajib serial

Migration/schema v16; producer evidence instrumentation; scanner/checkpoint/write persistence; AF-01–AF-10 rule implementation; HTTP permission registry/routes; scheduler/digest/health; UI/backoffice; browser evidence.

### Boleh paralel sebagai read-only/non-runtime work

Review threat-model coverage terhadap test matrix; read-only fixture/browser scenario review; owner/policy decision drafting yang tidak mengklaim gate closed.

### Tidak boleh paralel meskipun terlihat independen

Dua writing implementation subagents; schema migration anti-fraud bersamaan dengan lane migration lain; UI yang membangun API contract berbeda sebelum T12 selesai; external continuity implementation bersamaan dengan backup lane karena kontrak provenance/generation belum final.

## 7. Task breakdown

### Task 1 — Schema foundation v16 lane-local

**Files:**
- Create: `src/db/fraud-migration.ts`
- Modify: `src/db/schema.ts`
- Test: `tests/anti-fraud-schema.test.ts`

**Dependencies:** orchestrator schema lock; baseline schema v15.

**Interfaces produced:**
- `MIGRATION_0016` diekspor dan diterapkan setelah `MIGRATION_0015`.
- Semua tables/triggers/indexes §4.1 tersedia untuk service tasks.
- `PRAGMA user_version` lane-local menjadi 16 hanya setelah migration atomic lengkap.

**Acceptance criteria:**
- [ ] Upgrade bersih v15→v16 dan fresh database memiliki objects/constraints/indexes/triggers sesuai §4.1.
- [ ] Failure injection di tengah migration rollback atomic; tidak ada partial objects/user_version maju.
- [ ] Immutable triggers menolak UPDATE/DELETE fraud evidence, findings, sources, reviews, dan policy versions.
- [ ] `fraud_policy_active` hanya singleton; scan run completed tidak rewrite; checkpoint advance tidak regress.
- [ ] Closed cash session tidak dapat UPDATE/DELETE; open→closed atomik existing tetap berhasil.
- [ ] Tidak ada kolom money/qty/percent `REAL` baru; exact columns integer scale canonical.

**Negative tests wajib:**
- [ ] Insert evidence dengan negative money/qty/percent invalid sesuai constraint ditolak.
- [ ] Dedup key duplicate pada `fraud_findings` ditolak.
- [ ] Review tanpa reason atau reason >500 chars ditolak.
- [ ] Update closed session, delete finding, rewrite policy version, dan delete source link semuanya ditolak.
- [ ] Migration corrupt/partial tidak meninggalkan `user_version=16`.

**Verification:**
- [ ] `node --test tests/anti-fraud-schema.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing schema tests untuk objects, constraints, triggers, indexes, singleton, closed-session protection, dan failure atomicity.
- [ ] Implement `MIGRATION_0016` additive dalam satu migration string/helper yang diimport `src/db/schema.ts`.
- [ ] Jalankan focused test sampai hijau, lalu `npm run verify`.
- [ ] Commit hanya schema migration + schema registration + focused tests.

### Task 2 — Exact fraud numeric, evidence, dan policy primitives

**Files:**
- Create: `src/fraud/types.ts`, `src/fraud/exact-evidence.ts`, `src/fraud/policy.ts`
- Test: `tests/anti-fraud-exact-evidence.test.ts`, `tests/anti-fraud-policy.test.ts`

**Dependencies:** Task 1.

**Interfaces produced:**
- `legacyMajorRupiahEvidenceToMoneyMinor(value, label): MoneyMinor`
- `legacyQuantityEvidenceToQuantity(value, label): Quantity`
- `legacyPercentEvidenceToPercentRate(value): PercentRate`
- `moneyMinorToApiString(value): string`, `quantityToApiString(value): string`, `percentToApiString(value): string`
- `validateFraudPolicyRules(input): ValidatedFraudPolicy` dengan rule/version/scope/timezone/window/threshold exact.
- `compareObservedToThreshold(observed, threshold, comparator)` memakai exact cross multiplication/perbandingan scaled units.
- Types `FraudRuleInput`, `FraudRuleResult`, `FraudFindingDraft`, `FraudSourceRef`, `CoverageState`.

**Acceptance criteria:**
- [ ] Money policy integer rupiah dari spec dinormalisasi eksplisit ke minor scale 2; tidak ada factor-100 tersebar di rules.
- [ ] API/canonical serialization memakai decimal string, bukan bigint mentah/JSON number authoritative.
- [ ] Legacy numeric finite dibaca exact melalui decimal text; invalid/non-finite/negative invalid ditolak atau coverage sesuai context.
- [ ] Quantity scale 6 dan percent scale 6 exact; precision berlebih tidak dibulatkan diam-diam.
- [ ] Proposed policy values AF-01–AF-06 dapat direpresentasikan sebagai immutable versioned rules JSON dengan preview/disabled status.
- [ ] Location override menang atas installation default hanya untuk key yang disebut; unspecified keys inherit default.

**Negative tests wajib:**
- [ ] NaN/Infinity, malformed decimal, negative zero, negative policy money, window <=0, unknown rule key, role/user override, dan missing location parent ditolak.
- [ ] Money/qty/percent kind mismatch dan scale mismatch ditolak.
- [ ] Legacy exact-vs-legacy conflict tidak dipilih diam-diam.
- [ ] Threshold equality semantics benar: count equality triggers; money `>=`; rolling boundary `(T-window,T]` tidak salah sisi.

**Verification:**
- [ ] `node --test tests/anti-fraud-exact-evidence.test.ts tests/anti-fraud-policy.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis pure failing tests untuk parsing/scale/conversion/threshold boundaries.
- [ ] Implement wrapper exact minimal; jangan duplikasi exact-number engine.
- [ ] Tulis failing policy validation tests untuk default/override/version/hash.
- [ ] Implement policy normalization/validation deterministic.
- [ ] Run verification dan commit.

### Task 3 — Producer atomic evidence dan required domain audit

**Files:**
- Create: `src/fraud/producer-evidence.ts`
- Modify: `src/payments.ts` untuk payment evidence insertion di transaction existing
- Modify: `src/posting.ts` untuk sale evidence insertion dan domain audit emission di transaction existing
- Test: `tests/anti-fraud-producer-evidence.test.ts`, update targeted existing payment/posting tests

**Dependencies:** Tasks 1-2.

**Interfaces produced:**
- `insertFraudSaleLineEvidence(db, input)` dipanggil dalam sale posting transaction untuk setiap movement sale.
- `insertFraudSalePaymentEvidence(db, input)` dipanggil dalam transaction yang sama untuk setiap payment allocation.
- `writeDrawerCloseAudit(db, input)` menulis `drawer.session.closed` exact snapshot atomically dengan close.
- Domain audit events `sale.document.posted`, `inventory.adjust.posted`, `inventory.reversal.posted` emitted atomically di service/domain paths, bukan hanya HTTP.
- Evidence conversion menerima exact input bila ada dan validated legacy numeric bila exact input tidak ada.

**Acceptance criteria:**
- [ ] Sale document + movements + allocations + fraud line/payment evidence + journal/receivable facts + audit commit atau rollback bersama.
- [ ] List price snapshot sama dengan price yang dipakai policy/posting pada transaction itu; perubahan master kemudian tidak mengubah history.
- [ ] Payment evidence menyimpan flags `requires_bank`/`affects_cash_drawer` saat posting.
- [ ] Drawer close audit berisi exact session snapshot expected/counted/difference/opening/actors/session/device/location dan tidak dapat ditimpa.
- [ ] Idempotent replay mengembalikan committed result tanpa insert evidence/audit bisnis kedua.
- [ ] Detector scan failure tidak mempengaruhi sale/close/adjust/reversal; evidence insert failure justru rollback posting karena bagian transaction bisnis.

**Negative tests wajib:**
- [ ] Force failure pada evidence line insert, payment evidence insert, atau audit insert → tidak ada sale/movement/allocation/journal partial.
- [ ] Exact-vs-legacy conflict pada line/payment ditolak sebelum posting.
- [ ] Missing cost tetap null evidence, tidak nol; invalid precision/NaN ditolak.
- [ ] Replays tidak duplicate audit/evidence; key sama payload beda conflict.
- [ ] Closed-session mutation setelah trigger v16 ditolak; close race serialized satu hasil konsisten.

**Verification:**
- [ ] `node --test tests/anti-fraud-producer-evidence.test.ts tests/payments.test.ts tests/approval-sale-integration.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing tests rollback/atomicity/idempotency/snapshot exact.
- [ ] Implement conversion dan insert helper di `src/fraud/producer-evidence.ts` tanpa memanggil detector.
- [ ] Integrate helper di posting transaction existing minimal; jangan duplikasi posting engine.
- [ ] Tambah domain audit events di domain paths dengan payload bounded.
- [ ] Run focused regression, `npm run verify`, dan commit.

### Task 4 — Scanner read-only core, checkpoints, dedup, dan health persistence

**Files:**
- Create: `src/fraud/fact-reader.ts`, `src/fraud/scanner.ts`, `src/fraud/finding-store.ts`, `src/fraud/health.ts`
- Test: `tests/anti-fraud-scanner.test.ts`, `tests/anti-fraud-concurrency.test.ts`

**Dependencies:** Tasks 1-3.

**Interfaces produced:**
- `FraudFactReader` berisi hanya query methods typed per domain; tidak ada write methods/domain service imports.
- `FraudFindingStore.persistScanResult(input)` menulis scan run/findings/sources/checkpoint dalam `BEGIN IMMEDIATE` pendek.
- `runFraudScan(db, options): ScanSummary` memproses unprocessed source IDs, chunks <=500, checkpoint CAS, dan re-scan preceding seven days untuk repeated/rolling-pattern windows.
- `readFraudHealth(db): FraudHealth` mengembalikan last successful scan, stale >180s saat service running, failed run/coverage apa adanya.
- `buildDedupKey(input)` stabil exact: per-document `rule_id+rule_version+generation+source_type+source_id`; aggregate `rule_id+rule_version+generation+scope+fixed day/window anchor`; rolling anchor memakai latest contributing source ID dan emit hanya saat crossing from below threshold.

**Acceptance criteria:**
- [ ] Scanner tidak pernah menulis financial/inventory/identity/audit business facts; static dependency dan behavioral tests membuktikan write set hanya fraud tables + audit scanner events.
- [ ] Consistent read snapshot per chunk/run; ordering audit by id, movement/payment/session by id; timestamp-only cursor tidak ada; rolling windows `(T-window,T]` dievaluasi exact dan reset setelah condition false.
- [ ] Failed run tidak replace last complete result; checkpoint tidak maju; health menampilkan stale/error jujur.
- [ ] Duplicate concurrent scanner/process yang kalah unik dedup dianggap successful duplicate, bukan alert kedua.
- [ ] `SQLITE_BUSY` abort chunk, checkpoint tetap, retry scheduled berikutnya; tidak ada unbounded retry dalam sale.
- [ ] Historical scan bounded max 31 days/request, keyset pagination, resumable chunks; baseline scan chunked 500 tanpa writer lock saat computing.

**Negative tests wajib:**
- [ ] Inject scan store failure setelah computation → tidak ada partial findings/checkpoint maju.
- [ ] Inject duplicate dedup race dengan child process nyata → satu finding.
- [ ] Inject rollback/missing source IDs → coverage partial/unavailable, tidak dianggap bersih.
- [ ] Scanner failure tidak mem-block sale/close posting.
- [ ] Malformed finding draft/unknown source type/oversize source list ditolak sebelum persist.

**Verification:**
- [ ] `node --test tests/anti-fraud-scanner.test.ts tests/anti-fraud-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing tests cursor/chunk/dedup/failure/health/concurrency.
- [ ] Implement fact reader read-only dan pure scan planner.
- [ ] Implement finding store transaction pendek/CAS.
- [ ] Implement scan orchestration startup/manual-ready tanpa routes dulu.
- [ ] Run verification dan commit.

### Task 5 — AF-01 cash variance dan session duration detector

**Files:**
- Create: `src/fraud/rules/cash-sessions.ts`
- Modify: `src/fraud/scanner.ts` untuk registrasi rule
- Test: `tests/anti-fraud-rules-cash.test.ts`

**Dependencies:** Task 4.

**Interfaces produced:**
- `evaluateCashSessionRule(input): FraudRuleResult` pure deterministic.
- Fact reader methods `readClosedCashSessionsAfterId`, `readOpenCashSessions`, `readSaleTenderSummaryForSession`.
- Rule IDs/version contoh `af01.cash_variance`, `af01.repeated_signed_variance`, `af01.long_open_session` dengan policy-driven thresholds.

**Acceptance criteria:**
- [ ] Critical bila `abs(difference)>=50000` rupiah; warning bila `>=10000` atau percentage `>=1%` untuk expected positive; zero never triggers; expected zero skip percentage.
- [ ] Repeated same-sign nonzero differences dalam >=3 distinct closed sessions same cashier+location/7 days, signed sum abs >=10000, warn; plus/minus tidak netted.
- [ ] Session open >=16 elapsed hours warning; tidak auto-close.
- [ ] Exact closure snapshot/evidence pasca-producer dipakai; legacy rows tetap evaluable dengan coverage jelas. Detector tidak pernah recalculate closed expected cash dengan current mutable channel flags dan tidak memperbaiki totals; komposisi tender/change questionable hanya dilaporkan sebagai evidence.
- [ ] Expected cash existing dipahami sebagai opening float + drawer-affecting allocations - sale change + cash effect dari receivable counter payments yang memang sudah ada di baseline v15; formula itu bukan approval atas economic validity non-cash overpayment/change.
- [ ] Findings link session, opener/closer, actor/device/location, source sale/tender summary tanpa mengubah expected/counted/difference.

**Negative tests wajib:**
- [ ] Boundary just below/equal/above 10000, 50000, 1%, 3 sessions, 7 days, 10000 signed sum, dan 16 hours.
- [ ] Positive/negative variance tidak saling cancel; zero difference tidak trigger.
- [ ] Mixed tenders/change/opening float dan exact minor vs legacy rows tidak salah hitung.
- [ ] Close-other attribution tidak disamakan dengan cashier opener.
- [ ] Duplicate retry/restart tidak duplicate finding; detector failure tetap membiarkan closure audited.

**Verification:**
- [ ] `node --test tests/anti-fraud-rules-cash.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing pure rule fixtures dan SQL integration fixtures.
- [ ] Implement exact computation/aggregation rule.
- [ ] Register rule di scanner policy mapping.
- [ ] Run tests/verify dan commit.

### Task 6 — AF-02 discount, override, dan posting-margin detector

**Files:**
- Create: `src/fraud/rules/sales.ts`
- Modify: `src/fraud/scanner.ts`
- Test: `tests/anti-fraud-rules-sales.test.ts`

**Dependencies:** Task 5.

**Interfaces produced:**
- `evaluateSalesPatternRule(input): FraudRuleResult` pure deterministic.
- Fact reader methods sale lines + evidence + approvals by sale ref, grouped per cashier/location/day.
- Rule IDs `af02.override_count_or_reduction`, `af02.line_reduction_percent`, `af02.posting_margin_exception`.

**Acceptance criteria:**
- [ ] `q=-qty`, `L=list snapshot`, `P=unit price`, `d=discount percent`, `E=P*(1-d/100)` exact unrounded.
- [ ] Explicit discount `q*P*d/100` dan reduction from list `q*max(L-E,0)` tidak pernah double-counted.
- [ ] Warning bila >=5 distinct sale refs override per cashier+location+UTC day atau sum reduction >=100000 rupiah; line reduction >=10% warning.
- [ ] Margin warning bila known cost `E<C` (critical invariant/floor evidence) atau `E>=C`, `E>0`, margin `<5%`; null cost unavailable, never zero.
- [ ] Approved overrides tetap count dan carry approval reference; approval bukan absence of fraud. Price increases override tetapi bukan discount loss.
- [ ] Legacy rows tanpa list snapshot mempunyai coverage partial/unavailable, bukan false negative.

**Negative tests wajib:**
- [ ] Boundary just below/equal/above 5 refs, Rp100000, 10%, 5% margin, zero/negative edge price-cost.
- [ ] Fractional qty/partial discount/multiple lines count sale once; price increase tidak dihitung rugi.
- [ ] Missing list/cost menghasilkan coverage yang benar; original vs changed master tidak menggunakan current price.
- [ ] Cost/HPP tidak muncul di payload/title untuk actor tanpa `inventory.cost.read`.
- [ ] Restart/replay dedup; rollback sale tidak menyisakan evidence/orphan finding baru.

**Verification:**
- [ ] `node --test tests/anti-fraud-rules-sales.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis pure fixtures arithmetic exact dan boundary matrix.
- [ ] Implement aggregation exact/cross multiplication.
- [ ] Implement SQL reader/grouping/dedup/source links.
- [ ] Register scanner rule, run tests/verify, commit.

### Task 7 — AF-03 inventory corrections detector

**Files:**
- Create: `src/fraud/rules/inventory.ts`
- Modify: `src/fraud/scanner.ts`
- Test: `tests/anti-fraud-rules-inventory.test.ts`

**Dependencies:** Task 6.

**Interfaces produced:**
- `evaluateInventoryCorrectionRule(input): FraudRuleResult`.
- Fact reader methods reversal+original, adjustment rows, paired transfer rows, related cash session closure.
- Rule IDs `af03.reversal_frequency`, `af03.rapid_reversal`, `af03.after_close_reversal`, `af03.adjustment_frequency_or_value`.

**Acceptance criteria:**
- [ ] Warning >=3 distinct original document refs reversed per actor+location+UTC day; grouping counts documents, not rows/lines.
- [ ] Reversal <=10 elapsed minutes dari original warning; reversal of sale movement after joined cash session closed warning.
- [ ] Partial reversal dilaporkan sebagai partial inventory correction, never partial financial refund.
- [ ] Adjustment warning >=3 rows same item+actor+location/24h atau sum abs(qty*unit_cost)>=100000/actor+location/day; unknown cost leaves value rule unavailable but count works.
- [ ] Opposite-signed adjustments tidak netted; before/after valuation tidak dikarang. Transfer custody aging tetap deferred.
- [ ] Findings drill-down ke movement/original ref/kartu stok/session sesuai permission.

**Negative tests wajib:**
- [ ] Boundary 3 refs, 10 menit, close transition, 3 adjustment rows, 24 jam, Rp100000.
- [ ] Multi-line/reversed transfer dedup; missing original menjadi AF-06 invariant evidence, bukan diabaikan.
- [ ] Cross-location transfer tidak bocor; full detail requires both endpoints authorization.
- [ ] Unknown cost tidak nol; negative/positive adjustments tidak saling menghapus.
- [ ] Tidak ada money refund deduction atau auto-stock correction.

**Verification:**
- [ ] `node --test tests/anti-fraud-rules-inventory.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis pure dan integration fixtures boundary/dedup/attribution.
- [ ] Implement reversal/adjustment grouping exact.
- [ ] Register rule di scanner dan verify source links/coverage.
- [ ] Run tests/verify dan commit.

### Task 8 — AF-04 security dan sensitive changes detector

**Files:**
- Create: `src/fraud/rules/security.ts`
- Modify: `src/fraud/scanner.ts`
- Test: `tests/anti-fraud-rules-security.test.ts`

**Dependencies:** Task 7.

**Interfaces produced:**
- `evaluateSecurityAuditRule(input): FraudRuleResult`.
- Fact reader methods audit events after ID exact ordered, grouped actor/device/window.
- Rule IDs `af04.sensitive_change`, `af04.clock_rollback`, `af04.login_failure_burst`, `af04.approval_denied_burst`.

**Acceptance criteria:**
- [ ] Exact listed successful actions create critical local finding: `auth.permission.change`, `auth.role.create`, `auth.user.create`, `auth.user.disable`, `auth.user.enable`, `auth.secret.reset`, `auth.device.enrollment_created`, `auth.device.enrolled`, `auth.device.revoked`, `auth.config.change`, `auth.policy.create`, `auth.policy.update`; denied/error outcomes excluded.
- [ ] `security.clock_rollback_detected` critical immediately.
- [ ] Five `auth.login.failure` same known actor/device/15m warning; unknown actor groups only by device and stays unattributed.
- [ ] Five `approval.consume_denied` per actor/15m warning; observed audit throttling is lower bound, not exact count.
- [ ] AF-04 excludes `fraud.*`, `audit.read`, scans, ordinary report reads; no self-amplification.
- [ ] Unsupported future backup/restore producer action reported as unsupported/coverage, not silently enabled.

**Negative tests wajib:**
- [ ] Exact action matching, not broad `auth` prefix; grant/revoke both included; login success/read changes excluded.
- [ ] Boundary 4/5/6 events and 15-minute inclusive/exclusive rolling semantics.
- [ ] Null/unknown actor, truncated/redacted payload, malformed audit row tetap aman.
- [ ] Permission revocation effective immediately untuk surface access; global findings tidak visible tanpa `audit.read`/scope.
- [ ] Queue reads/fraud audits tidak membuat finding baru.

**Verification:**
- [ ] `node --test tests/anti-fraud-rules-security.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis fixtures exact action/boundary/redaction/recursion.
- [ ] Implement grouping and severity/dedup.
- [ ] Register scanner rule.
- [ ] Run tests/verify dan commit.

### Task 9 — AF-05 non-cash claims report read model

**Files:**
- Create: `src/fraud/noncash-claims.ts`
- Modify: `src/fraud/fact-reader.ts`
- Test: `tests/anti-fraud-noncash-report.test.ts`

**Dependencies:** Task 8.

**Interfaces produced:**
- `readNonCashClaimsReport(db, filter, access): NonCashClaimsReport` read-only.
- Report rows grouped date/location/sale actor/channel/bank dengan gross allocations exact, sale count distinct, allocation count, sale change separate.
- Status literal `unverified_external_claim` untuk semua rows.

**Acceptance criteria:**
- [ ] Non-drawer allocations grouped without double-counting sale totals saat multiple allocations share sale.
- [ ] Posted evidence flags pasca-v16 dipakai; legacy current flags memicu partial-coverage warning; malformed required-bank claims tidak silently excluded.
- [ ] Sale change displayed separately and never netted as refund/clearing.
- [ ] Bank labels require `payment.bank.read`; scope filtering sebelum totals; no reconciliation mutation endpoint.
- [ ] Tidak ada anomaly threshold atau owner notification untuk report ini.

**Negative tests wajib:**
- [ ] Mixed tender/multiple bank allocations/zero amount/no double-counted sale.
- [ ] Renamed/deactivated channel/bank dan changed metadata tidak mengubah posted snapshot.
- [ ] Actor tanpa bank permission mendapat redaction/denied label tanpa enumeration.
- [ ] Forbidden locations tidak masuk aggregate/counts.
- [ ] Tidak ada status `matched`, `not_found`, `missing_attachment`, receivable settled, custody cleared, atau journal write.

**Verification:**
- [ ] `node --test tests/anti-fraud-noncash-report.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis SQL read model tests mixed/scope/coverage.
- [ ] Implement exact aggregation/read model.
- [ ] Wire coverage metadata untuk digest/API nanti.
- [ ] Run tests/verify dan commit.

### Task 10 — AF-06 integrity dan local continuity detector

**Files:**
- Create: `src/fraud/rules/integrity.ts`, `src/fraud/continuity.ts`
- Modify: `src/fraud/scanner.ts`
- Test: `tests/anti-fraud-integrity.test.ts`, `tests/anti-fraud-continuity.test.ts`

**Dependencies:** Task 9.

**Interfaces produced:**
- `evaluateIntegrityRule(input): FraudRuleResult` pure deterministic per invariant.
- `verifyAuditStoredPayloadHash(row)` memakai exact writer serialization/hash contract yang diekspor/direuse aman.
- `assessContinuityInput(input): 'continuity_unknown' | ContinuityFindingDraft` gated adapter pure interface; tidak ada restore side effect.
- Rule IDs `af06.reversal_invariant`, `af06.sale_tender_invariant`, `af06.transfer_pair_invariant`, `af06.cash_close_invariant`, `af06.audit_hash_mismatch`, `af06.audit_id_gap`, `af06.continuity_unknown`.

**Acceptance criteria:**
- [ ] Missing original reversal, multiple reversal per original, inverse qty/item/direction mismatch critical.
- [ ] Missing sale/tender/line relation, allocation sum mismatch, total_paid-total vs change mismatch, effective sale lines vs header mismatch beyond legacy tolerance critical; exact minor fields pasca-v14 dipakai bila ada.
- [ ] Transfer ref+item exactly one outgoing/incoming pair equal abs qty/endpoints; duplicates shown ambiguous, no repair.
- [ ] Closed cash session missing closure fields atau counted-expected!=difference beyond tolerance critical; post-activation compare saved audit snapshot, never recalc with current flags.
- [ ] Audit payload hash mismatch critical; audit ID gap suspicious evidence only, never proof deletion. Missing suffix/whole-file replacement explicitly undetectable locally.
- [ ] Missing source audits pre-activation coverage gaps; post-activation missing required `sale.document.posted`/`inventory.adjust.posted`/`inventory.reversal.posted` critical sesuai activation high-water.
- [ ] External continuity missing/untrusted marker = `continuity_unknown`; authenticated lower high-water critical; no exact lost transactions invented.

**Negative tests wajib:**
- [ ] Inject every malformed source in isolated fixtures; legitimate legacy gaps labelled coverage, not fraud proof.
- [ ] Numeric tolerance boundary >1e-9 vs <=1e-9 legacy parity; exact minor rows tidak float.
- [ ] Null/truncated audit JSON hash uses stored text exactly; rolled-back writes vs real omissions dibedakan sebagai suspicious/non-proof.
- [ ] Trusted/untrusted/wrong-installation continuity markers; checkpoint failure; failed scan never wipes findings.
- [ ] Real two-process scan/source-write race yields complete committed evidence once, not torn snapshot.

**Verification:**
- [ ] `node --test tests/anti-fraud-integrity.test.ts tests/anti-fraud-continuity.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis invariant fixtures pure/SQL.
- [ ] Implement per-invariant detectors dan source links/coverage.
- [ ] Implement audit hash verifier reuse writer contract.
- [ ] Implement gated continuity pure adapter without activation.
- [ ] Run tests/verify dan commit.

### Task 11 — Policy lifecycle dan alert review lifecycle service

**Files:**
- Create: `src/fraud/policy-service.ts`, `src/fraud/review-service.ts`, `src/fraud/read-models.ts`
- Test: `tests/anti-fraud-policy-review.test.ts`

**Dependencies:** Task 10.

**Interfaces produced:**
- `createFraudPolicyVersion(db, actor, input): FraudPolicyVersion`
- `activateFraudPolicyVersion(db, actor, input): ActiveFraudPolicy` atomik pointer+audit.
- `addFraudFindingReview(db, actor, findingId, input): FraudFindingReview`
- `readFraudFindingWithLatestReview(db, actor, findingId)`
- Review disposition transition `open → acknowledged|investigating|explained|escalated`; reopen adalah review baru ber-reason.

**Acceptance criteria:**
- [ ] Policy versions immutable; activation atomik dengan audit old/new version refs; old version superseded tanpa rewrite.
- [ ] Preview/disabled rules visible; production activation requires owner decision reference yang tidak kosong sesuai gate policy yang disepakati execution.
- [ ] Review requires nonempty reason <=500, server reviewer identity, expected previous review id; stale concurrent review conflict.
- [ ] Implicated actor cannot mark own finding explained; owner conflict escalation recorded without closure.
- [ ] Review never clears/deletes original finding nor creates business exception/approval.
- [ ] Policy/review + audit commit atomically; audit failure rollback mutation.

**Negative tests wajib:**
- [ ] malformed policy, negative threshold, unknown rule, invalid override, missing activation reason/owner reference ditolak.
- [ ] self-explanation, empty/too-long reason, wrong previous review id, nonexistent finding, location forbidden ditolak/non-enumerating.
- [ ] concurrent reviewers with same previous id → exactly one success.
- [ ] policy activation audit failure leaves old active pointer unchanged.
- [ ] review audit failure leaves no review row.

**Verification:**
- [ ] `node --test tests/anti-fraud-policy-review.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing service tests lifecycle/CAS/atomicity/self-review.
- [ ] Implement policy service minimal atas schema.
- [ ] Implement review service + latest-review derivation.
- [ ] Run tests/verify dan commit.

### Task 12 — HTTP/API contract, permission registry, dan permission-filtered read models

**Files:**
- Modify: `src/identity/permission-registry.ts`, `src/server/http.ts`
- Create: `src/fraud/http-service.ts` untuk response shaping/redaction boundary
- Test: `tests/anti-fraud-http.test.ts`, `tests/anti-fraud-permissions.test.ts`, update `tests/permission-coverage.test.ts`

**Dependencies:** Task 11.

**Interfaces produced:**
- `GET /api/fraud/findings` → `fraud.read`
- `GET /api/fraud/findings/:id` → `fraud.read` plus per-source redaction/recheck
- `GET /api/fraud/digest?date=YYYY-MM-DD` → `fraud.read`
- `GET /api/fraud/health` → `fraud.read`
- `POST /api/fraud/scans` → `fraud.read`, CSRF, 1 per actor per minute
- `POST /api/fraud/findings/:id/reviews` → `fraud.review`, CSRF
- `GET /api/fraud/policy` → `fraud.policy.manage`
- `POST /api/fraud/policy-versions` → `fraud.policy.manage`, CSRF
- Registry internal surfaces sesuai §5.3.

**Acceptance criteria:**
- [ ] Unauthenticated 401; authenticated unauthorized/CSRF failure 403; semua route/internal scan/job registered.
- [ ] PIN session denied untuk semua fraud keys; remote restrictions exact; administrator no automatic grant; owner bootstrap/default grant all sesuai existing identity mechanism.
- [ ] Scoped reader hanya melihat authorized locations; global security findings require all-location owner context + `audit.read` sesuai spec.
- [ ] Detail melakukan per-source permission recheck; denied IDs non-enumerating 404/redacted without counts/totals from forbidden locations.
- [ ] Cost/HPP/margin/estimated loss only with `inventory.cost.read`; bank labels only `payment.bank.read`; audit/approval links only with respective permissions.
- [ ] Keyset pagination stable at equal timestamps; response uses exact decimal strings and never raw bigint.

**Negative tests wajib:**
- [ ] PIN/password/remote/scoped/disabled user/device/revoked/expired/session-version matrix relevant.
- [ ] No `audit.read` → security evidence redacted/denied; no cost read → titles/thresholds tidak leak HPP.
- [ ] Direct service calls tidak bypass enforcement; no generic SQL/admin endpoint.
- [ ] CSRF missing/invalid on mutations; manual scan rate limit per actor.
- [ ] Unauthorized finding id/detail/source does not leak existence, aggregate totals, labels, or location counts.

**Verification:**
- [ ] `node --test tests/anti-fraud-http.test.ts tests/anti-fraud-permissions.test.ts tests/permission-coverage.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing API/permission negative tests and registry coverage tests.
- [ ] Register keys/routes/internal surfaces; validate registry.
- [ ] Implement HTTP handlers thin over services/read models with audit/CSRF/network context.
- [ ] Implement response redaction/exact serialization.
- [ ] Run tests/verify dan commit.

### Task 13 — Scheduler, manual scan, digest, health, dan concurrency hardening

**Files:**
- Create: `src/fraud/scheduler.ts`, `src/fraud/digest.ts`
- Modify: `src/server/http.ts`, `src/server/index.ts`
- Test: `tests/anti-fraud-scheduler.test.ts`, `tests/anti-fraud-digest.test.ts`, `tests/anti-fraud-concurrency.test.ts`

**Dependencies:** Task 12.

**Interfaces produced:**
- `startFraudScanScheduler(deps): { stop(): void }` startup + every 60s while running.
- `runManualFraudScan(db, actor, input)` authenticated/manual trigger.
- `readFraudDigest(db, actor, date)` complete prior UTC day after successful catch-up scan.
- `readFraudHealth(db, actor)` stale after >180s while service running.

**Acceptance criteria:**
- [ ] Startup scan, periodic scan, restart catch-up, manual scan bounded, and digest day rollover work without OS scheduler dependency.
- [ ] Daily digest includes AF-01–04/06; AF-05 linked as unverified claims report, not anomaly count.
- [ ] Critical queue visible within one successful 60-second scan; historical/catch-up findings carry source and detection dates separately.
- [ ] Empty digest with stale/partial coverage says incomplete, never “no fraud”.
- [ ] Multi-process scans dedupe; source-write races produce exactly-once committed findings; scan failure does not block postings.
- [ ] Scan health storage failure surfaced to authorized owner as error, never healthy/zero false claim.

**Negative tests wajib:**
- [ ] Restart before/after UTC boundary; duplicate digest scan tidak duplicate notification/result.
- [ ] Manual scan invalid date range >31 days/invalid pagination/resume state ditolak.
- [ ] Two child processes scanning same fixture + concurrent sale/close/adjust write → complete once/no torn snapshot.
- [ ] SQLITE_BUSY leaves checkpoint unchanged and stale health visible.
- [ ] Scanner crash between running row and completion leaves failed/stale recovery without hiding error.

**Verification:**
- [ ] `node --test tests/anti-fraud-scheduler.test.ts tests/anti-fraud-digest.test.ts tests/anti-fraud-concurrency.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing scheduler/digest/concurrency fixtures.
- [ ] Implement scheduler lifecycle without leaking timers/handles.
- [ ] Implement digest/read health exact coverage semantics.
- [ ] Harden concurrency using child-process tests.
- [ ] Run tests/verify dan commit.

### Task 14 — Owner backoffice “Investigasi anti-fraud” UI

**Files:**
- Create: `src/client/fraud-api.ts`, `src/client/screens/admin/FraudScreen.tsx`, `src/client/screens/admin/fraud-model.ts`
- Modify: `src/client/App.tsx`, `src/client/auth.ts`, `src/client/styles.css`
- Test: `tests/client-anti-fraud-model.test.ts`, browser scenarios di Task 15

**Dependencies:** Task 13; UI implementation harus memakai `frontend-ui-engineering` + `no-ai-design-slop` saat execution.

**Interfaces produced:**
- Hash route `#/admin/fraud` plus focus/deep links yang compatible existing admin drill pattern.
- API client typed untuk findings/detail/digest/health/policy/review/manual scan.
- View models redaction-aware: unavailable/partial/complete coverage, severity, exact values, policy version, review timeline.

**Acceptance criteria:**
- [ ] Queue grouped day/severity/rule dengan filters actor/location/device/source/date dan keyset pagination.
- [ ] Detail shows observed value, exact threshold/window/policy version, coverage, source links, approval references, audit timeline, reviews.
- [ ] Critical badge updates by 60-second polling while screen open; offline owner sees on next access.
- [ ] Digest shows count/links and incomplete coverage honestly; zero findings only when coverage complete.
- [ ] Policy preview/disabled versions visible; activation affordance hanya bila permission + owner-decision input valid; UI tidak menyembunyikan server denial.
- [ ] Review form reason/CAS/self-review error actionable; explained findings remain historically visible.
- [ ] HTML/text source errors safely rendered; no raw HTML injection; accessible keyboard/focus/contrast sesuai existing UI baseline.

**Negative tests wajib:**
- [ ] Actor tanpa fraud permission tidak melihat nav/data; forbidden source links render redacted/non-enumerating explanation.
- [ ] No cost permission hides/redacts cost-derived values without layout leak; no audit read disables raw audit drilldown.
- [ ] Stale review conflict and server 403/409/422 states shown without losing draft reason.
- [ ] Partial/unavailable coverage never rendered as clean/zero state.
- [ ] Long actor/device/rule/source text tidak merusak layout mobile/desktop.

**Verification:**
- [ ] `node --test tests/client-anti-fraud-model.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Tulis failing client model tests untuk serialization/redaction/coverage/review states.
- [ ] Implement API client/model murni.
- [ ] Implement screen minimal sesuai existing admin patterns; jangan redesign paralel.
- [ ] Anti-slop/accessibility self-review dan perbaiki.
- [ ] Run tests/verify dan commit.

### Task 15 — Final acceptance matrix, browser evidence, load/concurrency, dan verify hardening

**Files:**
- Modify: `tests/browser-qa/smoke-plan.ts` untuk anti-fraud surface matrix
- Modify: `tests/browser-qa/run.ts` hanya bila fixture seeding anti-fraud memerlukan data/state tambahan
- Create: `tests/anti-fraud-load.test.ts` untuk fixture 100000 movements/10000 sales dan failure-injection measurements
- Create: `docs/design/anti-fraud-implementation-report.md` pada execution lane sebagai evidence matrix final; lane docs-only saat ini tidak membuat file tersebut

**Dependencies:** Tasks 1-14; owner/patrick execution gate.

**Interfaces produced:**
- Browser smoke entries untuk `#/admin/fraud` desktop/mobile/negative permission states yang deterministic dalam fixture.
- Load/failure measurement artifact berisi scan duration, posting latency, chunk count, duplicate count, checkpoint state, dan error-injection outcome.
- Final acceptance matrix machine-checkable/manual-reviewable yang memetakan AF-00–AF-07, shared contract, dan AF-G blocking disposition ke test/browser evidence.

**Acceptance criteria:**
- [ ] Browser desktop owner: queue critical, detail drilldown permission-aware, review CAS/conflict, digest zero/partial/data states, policy preview/activation denied/allowed sesuai fixture.
- [ ] Browser mobile/narrow viewport: queue/detail/digest usable, no horizontal corruption, focus readable.
- [ ] Negative browser evidence: scoped supervisor tidak melihat forbidden locations/cost/audit; PIN user tidak dapat akses fraud.
- [ ] Load fixture 100000 movements/10000 sales: scan chunks 500, measure scan duration and competing posting latency on target hardware; publish measurements, owner accepts rather than inventing pass threshold.
- [ ] Inject database busy/disk errors and show stale health/no lost checkpoint/no source mutation.
- [ ] Real same-host two-process races for critical write/consume/scan paths green.
- [ ] `npm run verify` green and browser harness artifacts recorded.
- [ ] Final report maps setiap acceptance row spec §5/§9 dan AF-G disposition ke concrete evidence.

**Negative tests wajib:**
- [ ] Browser denied/redacted states, stale coverage, scan failure, no raw HTML injection, no hidden cost leakage.
- [ ] Permission revocation during open screen effective on next request.
- [ ] Load/concurrency run tidak menghasilkan duplicate findings atau false healthy state.
- [ ] Regression `tests/anti-fraud-*.test.ts` lengkap, bukan hanya happy path.

**Verification:**
- [ ] `node --test tests/anti-fraud-*.test.ts`
- [ ] `npm run verify`
- [ ] `npm run test:browser`, dengan output artifact path dicatat dalam report.

**Steps:**
- [ ] Susun browser scenario matrix dari spec dan implement fixtures.
- [ ] Run desktop/mobile/negative evidence; fix root causes.
- [ ] Run load/concurrency/failure injection; publish measured numbers without inventing SLA.
- [ ] Run full verify/browser suite.
- [ ] Stop di Patrick ownership gate dengan evidence matrix lengkap.

## 8. Mapping exhaustive acceptance criteria spec

| Spec acceptance/rule area | Tasks yang membangun | Verifikasi utama |
|---|---|---|
| AF-00 existing block-only guardrails: identity/policy/immutable posting/exact approval/visibility tetap regression baseline; no detector bypass | T1-T4, T12, T15 | identity 17-item matrix existing, permission coverage, direct domain/service negative tests, child-process approval/sale races, `npm run verify` |
| AF-01 cash variance/session duration exact thresholds, repeated signed variance, long-open sessions, closure snapshot | T1, T3, T5, T13-T15 | `tests/anti-fraud-rules-cash.test.ts`, producer evidence tests, scheduler/browser evidence |
| AF-02 discount/override/posting-margin exact unrounded arithmetic, approval annotation, legacy coverage, cost redaction | T1-T4, T6, T12, T14-T15 | `tests/anti-fraud-rules-sales.test.ts`, exact evidence tests, permission/API/browser cost-leak checks |
| AF-03 inventory reversal/adjustment patterns, transfer pairing evidence, no financial refund semantics | T1-T4, T7, T10, T12-T15 | `tests/anti-fraud-rules-inventory.test.ts`, integrity tests, movement permission/browser evidence |
| AF-04 exact security/sensitive audit events, clock rollback, burst lower-bound semantics, no self-amplification | T1-T4, T8, T12-T15 | `tests/anti-fraud-rules-security.test.ts`, recursion/permission tests |
| AF-05 non-cash claims report read-only, all rows unverified, no double-count/reconciliation mutation | T1-T4, T9, T12-T15 | `tests/anti-fraud-noncash-report.test.ts`, API scope/redaction tests, browser report evidence |
| AF-06 local source invariants/audit hash/continuity evidence, honest undetectability, generation namespace | T1-T4, T10, T13-T15 | `tests/anti-fraud-integrity.test.ts`, `tests/anti-fraud-continuity.test.ts`, child-process/failure injection |
| AF-07 queue/digest/drill-down/review/health acceptance, keyset pagination, coverage honesty, no export | T4, T11-T15 | `tests/anti-fraud-policy-review.test.ts`, HTTP/API tests, digest/scheduler tests, client model/browser evidence |
| Shared exact money/quantity/percent contract and boundary semantics | T2-T10, T12, T15 | exact evidence tests, static no-new-REAL schema guard, API serialization tests |
| Alert lifecycle, permissions, audit coverage, self-review restriction, CAS review | T11-T15 | policy/review/http/permission/browser negative tests |
| Multi-process scan/source-write race, SQLITE_BUSY/stale health, no POS blocking | T4, T13, T15 | `tests/anti-fraud-concurrency.test.ts`, child-process tests, failure injection measurements |
| Load fixture 100000 movements/10000 sales and measured scan/posting latency | T15 | measured artifacts on target hardware; owner acceptance recorded, no invented latency pass |

## 9. Remaining owner gates yang benar-benar masih terbuka

Format berikut mengikuti ADR 0014: gate dicatat exact, rekomendasi conservative diberikan, tetapi **tidak satu pun dianggap accepted** sampai Patrick/owner menutupnya secara eksplisit. Tidak ada gate yang membuka ulang keputusan ADR 0012 atau ADR 0014.

### 9.1 Keputusan owner yang harus dicatat sebelum activation/pilot

| Gate | Exact decision needed | Rekomendasi conservative / dampak bila belum resolved | Blocking scope dalam plan |
|---|---|---|---|
| AF-G1 (D20) | Setujui tiap numeric rule, severity, UTC vs installation timezone, broad sensitive-change alerts, scan 60s/stale 180s, local digest vs remote delivery? | Approve proposed values untuk measured pilot; UTC awal dengan UI label eksplisit; daily digest + local critical queue; tuning lewat immutable policy version. | Blocking production alert activation. Implementation boleh membangun preview/disabled rules dan tests. |
| AF-G2 (D3-D5) | Confirm cashier discount/override defaults dan hard below-cost block, atau buat explicit below-HPP exception/minimum-margin policy? | Keep cashier locked/no manual discount without approval; preserve hard HPP floor; 5% detection-only. Floor exception requires separate spec. | Blocking any detector copy/UI yang menyiratkan pricing authority baru; not blocking read-only detection implementation. |
| AF-G3 (D6; ADR0012 #9) | Approve exact role/user-configurable list-price/HPP visibility defaults for fraud detail, bootstrap, and source drill-down? | Owner all; cashier operational sale price only; HPP/margin hidden; admin explicit grant; configurable visibility rather than hardcode. | Blocking final fraud detail exposure of cost/list-sensitive fields; backend must redact until resolved. |
| AF-G4 (D8,D19,D22) | Who may read/review/global-security-review/configure findings; must implicated owners use another reviewer; does variance require second count/approval? | Owner default; supervisor explicit location grant; no self-explanation; conflict escalates; close nonblocking; preserve count snapshot. Blind/second count separate drawer policy. | Blocking production review workflow activation and owner-conflict semantics. Service can enforce conservative no-self-explanation preview. |
| AF-G5 (D16,D18) | What evidence/audit retention duration, archive/hold, storage budget; when may investigator evidence be purged? | No automatic purge V1; immutable reviews/hold; protected archive later; no invented legal retention. | Blocking pilot retention claim and any purge implementation. No purge is built in V1. |
| AF-G6 (D15/D16; backup readiness G9) | Is external anchored continuity mandatory before pilot; are hash chaining/off-device replicas blockers before multi-store production; who approves restore/evidence survival? | Adopt continuity-before-pilot; owner-only/local restore with authenticated external evidence, pre/post markers, pre-restore snapshot. No tamper-proof claim for local scan. | Blocking external continuity activation and pilot-readiness claim. Local AF-06 scan can be built. |
| AF-G7 (ADR0012 #8) | Which journal mode/synchronous/checkpoint/busy-retry policy and shared anti-probing budget meet same-host multi-process durability? | Explicit SQLite operational contract + real child-process tests; move floor-probe budget to shared protected state before claiming multi-process rate limiting. No network writers. | Blocking multi-process security/durability claim. Concurrency tests mandatory in T13/T15. |
| AF-G8 (D7,D9-D14,D18) | May refund, credit, physical drawer command, import/batch repair, or shipped/received transfer activate before missing source/control specs exist? | No. Keep absent workflows disabled. Current instant transfer only narrow intra-installation instantaneous semantics unless owner requires shipped/received first. | Not blocking V1 detectors in this plan; blocks any expansion into deferred detectors/workflows. |
| AF-G9 (D17,D21,D22) | Is read-only remote fraud visibility without raw audit sufficient initially, and how are owner support/OS maintenance exceptions authorized/preserved externally? | Dedicated remote-readable redacted queue; raw audit still requires remote.admin; sensitive changes password/remote-restricted; explicit owner-approved support procedure outside detector. | Blocking remote visibility production claim and support-exception interpretation. Redacted read-only implementation can proceed. |

### 9.2 Yang tidak otomatis approved

- Production alert/pilot readiness, remote delivery, export, purge/retention duration, external continuity activation, atau restore survival claim.
- Below-HPP exception, new pricing authority, refund/return detection, credit aging/write-off detection, manual drawer hardware event detection, attachment/bank matching, cash movement ledger detection, atau transfer custody aging.
- Role grant baru di luar `fraud.read`, `fraud.review`, `fraud.policy.manage` yang direkomendasikan spec.
- Penggunaan attachment/receivables facts v15 sebagai proof of fraud/verification hanya karena tables sudah ada.
- Automatic account suspension, posting block, transaction reversal, stock correction, journal correction, bank verification, atau custody clearing.
- Angka threshold selain proposed test/preview values sampai AF-G1 ditutup.

### 9.3 Yang sudah diputuskan ADR 0014 dan tidak dibuka ulang

- Canonical IDR money minor scale 2/sen; quantity scale 6; percent/rate fractional scale 6.
- Tidak ada money `REAL` atau float arithmetic baru; API/canonical JSON exact decimal strings; SQLite canonical money integer representation.
- Runtime/schema implementation serial; migration lane-local dan orchestrator renumbering.
- Conservative control floor adalah production-grade floor, bukan feature ceiling; pelonggaran hanya lewat owner decision exact.
- Docs-only planning/research boleh paralel, tetapi implementation runtime/schema tetap serial.

### 9.4 Technical decisions yang bukan owner gates tetapi harus dibekukan saat execution

- Representasi detail SQL exact untuk observed/threshold non-money kinds selama schema §4.1 tetap immutable, exact, bounded, dan queryable.
- Mekanisme consistent read snapshot/chunking selama checkpoint/high-water semantics dan no-long-writer-lock invariant terbukti.
- Policy JSON schema concrete selama immutable/versioned/validated dan location override semantics spec tidak berubah.
- Cara composition root startup menghubungkan scheduler selama service stop/start deterministic dan tests tidak leaking timers.
- Visual layout final selama accessibility, redaction, mobile, dan anti-slop requirements terpenuhi.

## 10. Risks dan mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Migration number collision dengan lane lain | High | v16 lane-local only; orchestrator renumber; schema lock serial. |
| Detector accidentally mutates business facts | Critical | Strict read-only fact port, static dependency review, write-set behavioral tests, no domain mutation imports. |
| Legacy numeric semantics menyebabkan factor-100 atau float drift | High | Exact adapters named explicit, canonical scale2/6/6, conflict rejection, boundary/property fixtures. |
| Mutable channel/item metadata dipakai sebagai history | High | Producer snapshots required; legacy coverage partial/unavailable; never infer posted flags from current rows after evidence exists. |
| Audit/scan recursion membuat alert amplification | Medium | AF-04 exact exclusions and recursion tests. |
| Permission redaction leaks HPP/location/global evidence | Critical | Per-source recheck, aggregate filtering before totals, non-enumerating denial, negative API/browser tests. |
| Scanning membebankan POS SQLite writer | High | Chunk 500, no writer lock while computing, short write transactions, busy retry next schedule, load measurement before owner acceptance. |
| Checkpoint/dedup race duplicate/miss findings | High | Unique dedup keys, CAS checkpoint, child-process tests, failed run never replaces last complete. |
| Restore/backup continuity overclaimed | Critical | Generation `unanchored-baseline`, continuity unknown default, external adapter gated, no tamper-proof claims. |
| Deferred threats falsely appear covered | High | Explicit non-goals, coverage labels, activation gates, acceptance mapping. |

## 11. Execution checkpoints

### Checkpoint A — foundation ready (after Tasks 1-4)

- [ ] Migration v15→v16 lane-local clean/atomic.
- [ ] Exact policy/evidence primitives green.
- [ ] Producer evidence/audit atomically integrated without scanner coupling.
- [ ] Scanner read-only write-set boundaries proven.
- [ ] Owner/orchestrator review before detector breadth.

### Checkpoint B — deterministic detectors ready (after Tasks 5-10)

- [ ] AF-01–AF-06 backend rules green with boundary/unavailable/coverage/negative tests.
- [ ] No financial/stock/approval/journal mutation from scanner.
- [ ] Legacy vs exact evidence handling explicit.
- [ ] Owner/orchestrator review before exposure API/UI.

### Checkpoint C — controlled access and operations ready (after Tasks 11-13)

- [ ] Policy/review lifecycle atomic/audited.
- [ ] HTTP permission matrix, CSRF, remote/PIN/scope redaction green.
- [ ] Scheduler/digest/health/concurrency child-process evidence green.
- [ ] Relevant AF-G1/G3/G4 execution decisions recorded before production activation semantics.

### Checkpoint D — complete (after Tasks 14-15)

- [ ] UI desktop/mobile/negative browser evidence complete.
- [ ] Load/failure injection measurements recorded.
- [ ] `npm run verify` and browser harness green.
- [ ] Implementation report maps every spec acceptance row and AF-G disposition to concrete evidence.
- [ ] Patrick ownership gate review before merge/integration.

## 12. Explicit non-goals

Non-goals V1 berikut tidak boleh diklaim atau diselundupkan:

1. Automatic blocking/reversal/cancellation/stock correction/approval consume/account suspension/journal posting/bank verification/custody clearing berdasarkan fraud threshold.
2. Financial refund/no-reference-return ratio atau refund fraud detection; deferred ke `deposits-returns-refunds` dan D7.
3. Credit aging, duplicate/new customer credit fraud, receivable payment/write-off/double-allocation detection; deferred ke receivables/credit lanes dan D10-D12 meskipun schema v14 sudah ada.
4. Hardware/manual drawer-open frequency detection; requires explicit device command + reason/session attribution dan D9.
5. Outside-opname-hours, categorized shrinkage, import/batch repair detection; requires inventory/opname control lane D13/D14.
6. Shipped/received transfer custody aging; current transfer instant and separate workflow/policy required.
7. Backup creation/restore attempt production alerts atau external continuity proof; requires authenticated backup provenance/anchors/generation contract plus AF-G6.
8. Historical master price-change/after-hours correlation; requires immutable price-management producer dan AF-G2.
9. Exact below-threshold gaming atau customer-collusion fraud scoring; V1 threshold/customer provenance insufficient, sehingga hanya threshold/findings spec yang dilaporkan.
10. Precise historical effective-access reconstruction; V1 shows observed audit change timeline only.
11. Manual cash-in/out/transfer pattern detection; requires cash workflow ledger/documents.
12. Missing attachment/reused proof/bank matching/non-cash verification; attachment/reconciliation lanes plus D18 required. Attachments v15 alone are not proof.
13. Remote push, email/WhatsApp/Telegram, ML/scoring, cross-store aggregation, export endpoint, full hash chain/replica, or cloud dependency.
14. Fraud dismissal as business approval; review never creates exception or changes source documents.
15. Production restore/backup activation decisions already owned by backup lane/ADR 0013/readiness gates.
16. Production/pilot-readiness assertion merely because implementation tasks finish.

## 13. Docs-only lane validation performed saat plan ditulis

Structural self-review docs-only terhadap file ini mencakup:

- Output wajib user ada: serial task breakdown format receivables-plan; detection engine read-only terhadap facts; exact money/quantity; alert lifecycle+permission+audit; negative tests per task; owner gates eksplisit; migration lane-local provisional v16+ dengan renumber instructions; non-goals eksplisit.
- Baseline dikoreksi eksplisit dari evidence spec v6 menjadi current schema v15; v16 dinyatakan non-final dan v17+ reserved integration-only.
- Semua AF-00–AF-07 dan shared contract termap pada task/verification di §8.
- Setiap Task 1–15 memiliki files, dependencies, interfaces, acceptance criteria, negative tests wajib, verification, dan steps.
- Tidak ada placeholder status kerja yang belum diisi; tidak ada production runtime/schema/test/config yang diubah oleh lane ini.
- `git diff --check` dijalankan sebelum commit dan tidak menghasilkan whitespace/error output.

Dokumen ini tidak mengklaim runtime verification karena lane memang docs-only.
