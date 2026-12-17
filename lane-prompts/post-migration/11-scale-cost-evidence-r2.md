# Lane 11 r2 — WS-01 scale-cost evidence fix (PRE-MIGRATION BLOCKER)

Kamu lane `ws01-scale-cost-evidence-fix`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push.

**Revisi r2 terhadap `11-scale-cost-evidence-fix.md` (r1):** prompt ini adalah versi dispatch-ready yang direanchor ke program R2. Spesifikasi teknis authoritative adalah **`docs/ops/ws01-scale-cost-fix-design-2026-12.md`** — baca dokumen itu penuh sebelum coding; prompt ini merangkum kontrak, precondition, dan deliverable. Jika ada konflik antara prompt r1 dan dokumen desain, dokumen desain menang.

## POSISI DALAM PROGRAM — BACA DULU

Lane ini adalah **WS-01, blocker pre-migration pada critical path pertama** menurut `docs/ops/pre-migration-program-r2-2026-12.md` (gate G1). Folder `post-migration` hanya artefak penamaan sejarah; pekerjaan inti adalah **hotfix pre-migration plus repair evidence yang diintegrasikan ke EM-6/EM-7**.

Konteks produksi yang mengubah urgency: ~2,9 juta sales, 10 tahun data, 800–4.000 transaksi/hari. Monolithic migration terbukti mustahil (EM-6 `RangeError` 100k/250k, heap OOM 500k), sehingga program R2 memiliki WS-02 EM-6 streaming dan WS-03 archive-cutoff copy-forward. Lane ini mendahului keduanya:

- **WS-01 → WS-02:** golden vector/digest streaming byte-exact diambil dari baseline pasca-WS-01 (`docs/ops/em6-streaming-redesign-2026-12.md` line 57, 501). Jangan paralel-write dengan WS-02.
- **WS-01 → WS-03:** scan/replay/proof lane ini menjadi primitive baseline cost derivation archive-cutoff, termasuk rows archive-era (desain section 12.2).
- Jika owner ternyata sudah menjalankan EM-10 production, STOP dan eskalasi: desain ini tidak boleh diterapkan retroaktif setelah kolom provenance legacy dibuang.

## PRECONDITION KERAS — jangan mulai implementasi sebelum semua benar

1. Database produksi masih pada base schema dual-write (`user_version` 25 atau lane-local exact-money belum final). Jika `user_version` sudah `905` dan `exact_money_em10_retirement_state.status='retired'`, STOP.
2. Jika EM-6/EM-7 production sudah pernah dijalankan tetapi EM-10 belum selesai, STOP dan minta owner decision incident-response — artifacts migration hash-locked/single-use.
3. Owner menyetujui tertulis: (a) freeze implementation dibuka sempit khusus P0 ini; (b) policy unified system-derived moving-average cost memakai exact integer authority di semua mode transisional; (c) seluruh rehearsal/runbook exact-money diulang karena migration semantics berubah.
4. Baca minimal sebelum coding:
   - `docs/ops/ws01-scale-cost-fix-design-2026-12.md` — spesifikasi authoritative (WAJIB penuh);
   - `docs/reviews/scale-capacity-2026-12.md` terutama temuan write-path P0;
   - `ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json`;
   - `docs/ops/pre-migration-program-r2-2026-12.md` (posisi WS-01, gate G1);
   - `docs/ops/em6-streaming-redesign-2026-12.md` (kontrak baseline byte-exact);
   - `docs/ops/exact-money-production-migration-runbook.md`;
   - `docs/design/exact-money-em8-capability-report.md` untuk zero-rejected/hash-lock posture;
   - lane prompts `01-payment-drawer-exact-only.md` dan `02-movement-posting-exact-only.md` supaya cleanup pasca-migrasi tidak bentrok.
5. Lane ini serial sendiri sampai `npm run verify` dan migration rehearsal ulang selesai. Lane 09/10 dan lane lain rebase setelahnya.

## CLUSTER/ENTRY BASELINE

Root cause P0 (evidence di `3b30058`, detail desain section 1):

- 100k, item `6678`, movement `173899`: `unit_cost=9973.619999999999`, `qty_scaled=-1000000`, `unit_cost_minor=null`; probe berikutnya gagal `exact inventory cost evidence unavailable`.
- 500k, item `8040`, movement `739977`: `unit_cost=9069.199999999999`, `qty_scaled=-1000000`, `unit_cost_minor=null`; sama.
- Mekanisme: `src/posting.ts:438-458` floating SQL aggregate → `src/posting.ts:762-784` exact sale non-retired tidak mengisi exact cost → `src/posting.ts:275-282` conversion failure ditelan null → `src/posting.ts:289-339` insert silent `unit_cost_minor NULL` → `src/posting.ts:467-474` preflight fail-closed pada sale berikutnya. Self-poisoning.

Ini production correctness bug pada base schema v25/transitional mode, bukan bug fixture.

## SCOPE KEPEMILIKAN FILE (r2 — dikoreksi terhadap r1)

Boleh disentuh implementer lane ini hanya setelah owner gate:

- `src/posting.ts` — write path sale/transfer/adjust/reversal, helper `derivedExactMovementCost`, invariant `insertMovement`, validasi input purchase/positive-adjust.
- `src/lib/exact-number.ts`, `src/lib/exact-values.ts` hanya bila conversion/format helper existing memang harus dipakai ulang atau diperkuat; jangan redesign API public. **Koreksi r1: `src/lib/exact-money.ts` tidak ada di repo** — helper exact money/quantity/percent ada di `src/lib/exact-values.ts`; `exactMinorAsLegacyNumber` adalah helper local `src/posting.ts:533-537`.
- `src/server/http.ts` hanya untuk klasifikasi error evidence-internal agar tidak menjadi 400 validation biasa.
- `src/db/exact-money-conversion.ts` (`CleansingOutcome` + report shapes), `src/db/exact-money-em6-migration.ts` (scan/staging/report wiring), `src/db/exact-money-em7-migration.ts` (rebuild linkage), `src/db/exact-money-precondition-artifacts.ts` (kind/validator/map), `src/db/exact-money-em8-precondition-artifacts.ts` bila binding evidence memerlukan.
- `src/db/exact-money-em9-cutover.ts`, `src/db/exact-money-em10-retirement.ts` hanya untuk readiness cost completeness predicate; jangan mengubah cutover/retirement semantics final di luar itu.
- `src/db/exact-money-production-migration.ts`, `src/db/exact-money-operator-entrypoint.ts`, `src/db/backup-lane-schema.ts`, `src/db/runtime-schema-contract.ts` hanya untuk artifact wiring/production CLI dan readiness/provenance checks.
- tests: `tests/posting.test.ts`, `tests/posting-invariants-fuzz.test.ts`, `tests/exact-money-em6-migration.test.ts`, `tests/exact-money-em7-migration.test.ts`, `tests/exact-money-production-two-cli.test.ts`, test server/API sale error, dan test tool scan/plan baru.
- `scripts/`, `ops/`, `docs/` untuk scan/plan repair tool, rehearsal ulang, runbook amendment, evidence baru.

JANGAN sentuh payments/drawer, sales-returns, opname, read-model accounting, atau schema v26 baru. Jangan membuat tabel runtime overlay baru. Jangan direct `UPDATE movements` sebagai mekanisme repair normal. Jangan mengubah `unit_price`/`discount_percent` evidence chain.

## PEKERJAAN (kontrak ringkas — detail exact di dokumen desain)

1. **Reproduksi merah deterministic dulu** (T1/T2 desain): sequence purchase `12@11552.59`, `8@18094.80`, `15@4948.28`; exact rational `10217.533714285714…` → half-up `1021753` minor. HEAD menghasilkan floating `10217.533714285713` → sale pertama `unit_cost_minor NULL`, sale kedua throw. Test membuktikan write-side (compatibility REAL exact-representable + minor terisi) dan read-side (sale kedua berhasil) secara terpisah, plus seeded dirty row tetap fail-closed.
2. **Runtime prevention** (desain section 4): helper `derivedExactMovementCost`; unified exact authority di semua mode untuk sale (exact + legacy-only path), transfer (out/in cost identik), negative adjust, reversal (exact sumber atau fail-closed).
3. **Invariant no-silent-null** (desain section 5.1): `insertMovement` throw `exact movement cost evidence cannot be represented` bila cost non-null tidak terkonversi. Validasi caller input cost scale >2 ditolak sebelum insert (desain section 5.2).
4. **Klasifikasi error HTTP** (desain section 6): evidence-internal bukan 400 validation; safe message tetap; tidak expose internals.
5. **Owner-correction artifact `movement_cost_owner_corrections`** (desain section 7): slice EM-6, envelope mengikuti posture artifact existing persis, correction rows dengan `reconstructionMethod='moving_average_replay'` + proof hash per row, semua validation failure = migration gagal, hash masuk `preconditionEvidenceHash` secara eksplisit.
6. **Deterministic replay scan/plan/verify/seal** (desain section 8): klasifikasi `migration_convertible`/`scale_or_conflict_repair_candidate`/`manual_owner_required`/`blocked_by_manual_input_cost`; replay `ORDER BY id` meniru `exactAverageCost` state; journal corroboration; transfer pair cost-identik; dua-run byte-identical; workflow dua fase (draft pra-window → verify+seal dalam window; plan hash berubah = abort).
7. **Integrasi EM-6** (desain section 9-10): outcome `owner_corrected`, `owner_corrected_count` benar-benar terisi (DDL sudah ada), staging `conversion_status='owner_corrected'` + exact hash dari output corrected.
8. **Integrasi EM-7/EM-9/EM-10** (desain section 11): corrected units survive rebuild; readiness cost completeness dua varian schema-aware di EM-9 **dan** EM-10; tidak over-block rows legitimately unvalued.
9. **Runbook amendment** (desain section 14): runtime hotfix tidak membuka item yang sudah dirty; item dirty tetap fail-closed sampai artifact + rebuild; satu-satunya path supported mempercepat migration window; seluruh rehearsal/positive-chain/drill diulang dari awal.
10. **Test matrix lengkap T1–T24** (desain section 13) — implementasi belum selesai sebelum semuanya ada dan pass.
11. **Verification**: focused tests dahulu, lalu `npm run verify` penuh; rehearsal exact-money relevan pada fixture/copy termasuk positive-chain zero-rejected proof; evidence di `ops/` sesuai konvensi repo. Jangan klaim production-ready hanya karena unit tests hijau.

## RISIKO KHUSUS

- **HIGH — migration evidence invalidation.** Semantics conversion berubah; mitigasi owner gate + rehearsal ulang + serial tunggal.
- **HIGH — financial behavior change kecil tapi nyata.** Legacy compatibility cost kini canonical exact minor rounded half-up; owner-approved karena COGS/journal future dapat berbeda fraction-of-sen dari floating lama.
- **HIGH — repair salah dapat mengarang cost.** Mitigasi eligibility system-derived saja, deterministic replay, journal corroboration, manual-required untuk input facts, artifact hash/owner approval.
- **MEDIUM — operational outage sementara** pada item dirty sampai migration repair; jangan sembunyikan dari owner/runbook.
- **MEDIUM — circularity replay**; mitigasi ordering deterministic + proof per row + dua-run byte-identical.
- **MEDIUM — archive-cutoff coupling baru (r2).** Baseline derivation WS-03 memakai replay atas seluruh history termasuk rows archive-era; interface proof harus disepakati sebelum WS-03d (desain section 12.2).

## DEPENDENCY (r2)

- Harus selesai sebelum evidence EM-6 production di-seal, sebelum WS-02 final integration, dan sebelum lanes post-migration 01–17 executable.
- Tidak bergantung pada EM-6 streaming implementation, tetapi WS-02 wajib memakai baseline pasca-lane-ini; perubahan semantics cost setelah WS-01 merged membutuhkan owner decision baru.
- Berinteraksi dengan WS-03 archive-cutoff (primitive replay/proof untuk baseline cost derivation) dan WS-04 rehearsal-at-scale (copy produksi gate final).
- Tidak perlu regenerate fixture besar hanya untuk membuktikan bug — deterministic repro kecil cukup; scale fixture smoke boleh sebagai smoke tambahan bila window owner memungkinkan.
- Setelah EM-10 selesai, lane `02-movement-posting-exact-only` menghapus compatibility branches; lane ini tidak boleh melakukan deletion itu lebih awal.

## OUTPUT — commit implementation lane harus berisi

1. runtime prevention write-side dan invariant no-silent-null;
2. regression tests deterministic T1–T24 dan migration/repair tests;
3. owner-correction artifact validation + deterministic scan/plan/verify/seal tool;
4. EM-6/EM-7 integration evidence untuk `owner_corrected` movement costs, termasuk `owner_corrected_count` terisi;
5. readiness cost completeness EM-9/EM-10 + tests tidak over-block;
6. runbook amendment dan rehearsal evidence baru di `ops/`;
7. ringkasan `npm run verify` hijau plus explicit note apakah scale fixture smoke dijalankan atau tidak.

Lane prompt ini desain siap-dispatch. Jangan mulai coding dari prompt ini sebelum precondition owner gate di awal terpenuhi.
