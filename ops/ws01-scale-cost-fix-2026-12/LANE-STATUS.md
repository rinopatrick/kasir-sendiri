# WS-01 lane status evidence — 2026-12-20

Branch: `x/ws01-scale-cost-fix-r1`. Verify: `npm run verify` PASS (VERIFY_RC=0, ~1951 tests).

## Selesai (committed)

1. **Write-path exact moving-average cost (design sections 2-5)** — `src/posting.ts`:
   - Sale exact-input & legacy-only derive cost dari `exactAverageCost` authority (D1 unified policy); canonical half-up minor rounding; legacy floor check exact-ratio via exact-decimal minor conversion.
   - Transfer pair exact cost identical di semua mode; negative adjustment exact derived cost; reversal memakai canonical `unit_cost_minor` sumber; costed-but-exact-missing fail closed.
   - `insertMovement` invariant 5.1: costed row dengan exact cost NULL → throw `exact movement cost evidence cannot be represented`.
   - `assertLegacyInputCostScale2` (5.2): caller legacy REAL cost scale >2 ditolak di postPurchase dan positive postAdjustment.
   - Tests: `tests/posting-exact-derived-cost.test.ts` 9/9 green.
2. **HTTP error classification (design section 6)** — `src/server/http.ts` validationError: exact-evidence integrity errors → 500 `evidence_integrity_error` dengan pesan generik aman, bukan 400 validation. Regression test HTTP end-to-end di `tests/exact-money-api-contract.test.ts` (poisoned movement via direct INSERT — immutability trigger membuktikan UPDATE tidak bisa, yang benar).
3. **Static guard baseline**: surgical re-fingerprint 1 entry (`43c79a53…` → `df573d5e…`) untuk SELECT reversal non-retired yang dimodifikasi per spec 4.5 — debt sama, provenance owner-reviewed tidak berubah.
4. **Fixture updates** (ekspektasi canonical exact-semantics): posting.test.ts (epsilon unvalued row kini membawa exact qty evidence), read-models.test.ts (stock card fixture dual-write exact), archive-cutoff-characterization.test.ts (konvergensi canonical: 1.304/1.306667/0.784), identity-http-auth.test.ts (sanitize test kini assert 500 evidence_integrity_error, assertion anti-bocor dipertahankan).

## Precondition production-DB: vacuously satisfied — TERDOKUMENTASI

Investigasi 2026-12-20 (owner-confirmed): kasir-sendiri **belum pernah dipakai jualan nyata**; toko memakai ketoko.co.id (cloud vendor Inspirasibiz). Tidak ada database produksi kasir-sendiri di mesin manapun — drive `D:\` tidak ada, pencarian menyeluruh drive C: menemukan hanya fixture test 30KB. Maka:
- `user_version` 25 & EM-6/EM-7 never-run: vacuously true (tidak ada DB produksi sama sekali).
- **Tidak ada data keracunan produksi** — audit Desember memakai data sintetis (`scripts/scale/seed-production-scale.ts`, mulberry32 seed 20260331). Bug nyata di kode, tetapi belum sempat meracuni data apa pun.

## Belum selesai — handoff untuk sesi berikutnya

1. **Repair/cleansing wiring EM-6/EM-7** (lane scope lines 50-54): scan/plan/verify/seal + `owner_corrected` rows di `exact-money-conversion.ts`, `exact-money-em6-migration.ts`, `exact-money-em7-migration.ts`, precondition artifact kinds. **Tetap dibutuhkan** meski tidak ada data keracunan sekarang — saat data riil ketoko.co.id kelak diimpor/dimigrasi, baris legacy tanpa exact evidence akan ada dan EM-6/7 wajib punya cleansing path. Prioritas lebih rendah dari sebelumnya karena tidak ada pasien darurat.
2. **Independent adversarial review** atas diff implementation ini (aturan lane + AGENTS.md review lifecycle) — belum di-dispatch.
3. **Rehearsal ulang** EM-6/EM-7 end-to-end setelah repair wiring ada.
4. **Integrasi ke integrate/keeper** setelah review READY.
5. WS-02 (KPI performa laporan skala 2,9 juta transaksi) tetap frozen menunggu WS-01 closure + keputusan tertulis owner.

---

## Update 2026-12-20 (sesi lanjutan) — repair scan/plan core + rehearsal

### Selesai sesi ini

1. **Scan/plan core** (`scripts/movement-cost-repair-lib.ts`, commit di branch x/ws01-scale-cost-fix-r1):
   klasifikasi per-row precedence kontrak r1 4.2 (exact-presence guard → baseline conversion bersama
   `evaluateMovementBaselineColumn` yang diekspor dari exact-money-conversion.ts → quantity gate →
   business eligibility), inheritance reversal scan-level, replay per item ORDER BY id dengan state
   exact integer (costedQtyUnits, costSumMinor), kandidat = roundHalfUp moving average dari state
   sebelum row, transfer pair consistency, downstream blocking, planHash/scanHash sha256 canonical.
   15/15 test hijau (`tests/movement-cost-repair.test.ts`).
2. **CLI read-only** `scripts/movement-cost-repair-plan.ts scan|plan <db> [--out draft]`.
3. **Rehearsal end-to-end** pada fixture dirty (`rehearsal-dirty.sqlite`): sale keracunan menerima
   1650000 (verifikasi manual benar), purchase keracunan manual_required, double-run determinism
   proof byte-identical. Evidence: `rehearsal-scan-plan-evidence.md` + draft json.

### Belum selesai (slice berikutnya, urutan prioritas)

1. **Artifact streaming validator** di `src/db/exact-money-precondition-artifacts.ts` — contract names
   lengkap di `docs/reviews/ws01-streaming-contract-r1-2026-12.md` section 3 (constants, error class
   + 33 failure codes, correction value object, survey+validation two-pass, canonical byte rules v1
   section 2.3, ingestion batching 512, accessor). Ini slice terbesar yang tersisa.
2. **SQLite workspace/sink/accessor** (WS-02 territory per kontrak section 1 — coordinate).
3. **EM-6 scan integration**: validator dipanggil selama conversion scan; dirty null-exact rows dengan
   correction → repaired evidence; `markUsed()` dalam scan batch transaction; `assertAllUsed()` aggregate;
   shaped failure `owner_correction_use_accounting_failed` untuk unused corrections.
4. **Seal/verify CLI** + envelope binding (installation/schema/app/backup/window, createdAt ordering).
5. **EM-7 apply wiring**.

### Catatan scope penting untuk owner/session berikutnya

XG-01 scope tertulis asli: "write-path cost di src/posting.ts dan modul costing/movement-cost beserta
test terkait". Repair machinery (scripts/movement-cost-repair-*, exact-money-precondition-artifacts,
EM-6/7 wiring) berada di luar teks sempit itu meskipun masih dalam desain WS-01 yang sama. Owner sudah
verbal menyetujui "kerjakan semuanya sampai selesai" — tetapi untuk konsistensi worksheet, sebaiknya
ada amendment tertulis XG-01 yang memperluas scope ke repair tooling sebelum slice validator/EM-6
dikerjakan. Tanyakan owner di sesi berikutnya.

### Verify

`verify-ws01-repair.log` — cek RC=0 dan pass count sebelum integrasi.

## Update 2026-12-20 (sesi 3, akhir) — gate WS-02 + slice validator

1. **Amendment XG-01 tercatat** di owner-packet: scope WS-01 diperluas ke artifact contract + repair tooling (ratifikasi retroaktif scan/plan yang sudah terintegrasi), freeze WS-02 dibuka. CATATAN: field digest mesin XG-01/XG-02 masih `________` — hitung dengan tool di sesi berikutnya.
2. **WS-02 belum boleh coding** — XG-03 butuh evidence streaming validator implemented+tested; XG-04 belum dijawab owner. Keduanya precondition keras.
3. **Slice berikutnya yang harus dikerjakan pertama**: implementasi `src/db/exact-money-movement-cost-corrections.ts` — streaming validator artifact movement_cost_owner_corrections per kontrak `docs/reviews/ws01-streaming-contract-r1-2026-12.md` section 2-3. Design sudah fully digested dalam percakapan ini: canonical byte verification via custom parser (duplicate key + sort-order detection saat parse, byte-equality re-emission untuk sisanya), envelope binding mengikuti pola `validateExactMoneyExecutionArtifacts`, semantic validation memakai `evaluateMovementBaselineColumn` bersama, ingestion batch 512 via sink interface (sink SQLite konkret = territory WS-02). SATU PERCOBAAN implementasi terpotong karena context — file dihapus bersih, tidak ada sisa rusak. Tulis file dengan write tool (bukan heredoc — heredoc shell truncate di ukuran besar).
4. Urutan setelah validator: golden vectors test → XG-03 evidence pack → tanya owner XG-04 → baru WS-02 lane 18 (multi-sesi, 17 hard constraints).
