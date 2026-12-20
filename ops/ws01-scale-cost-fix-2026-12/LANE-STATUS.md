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
