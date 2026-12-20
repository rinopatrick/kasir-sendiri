# WS-01 repair rehearsal evidence — scan/plan deterministic replay (r1)

Tanggal: 2026-12-20. Tooling: `scripts/movement-cost-repair-lib.ts` +
`scripts/movement-cost-repair-plan.ts` (read-only; tidak pernah menulis db/artifact).

## Fixture

`rehearsal-dirty.sqlite` (transitional schema penuh, 4 rows movements):

| id | type | qty | unit_cost legacy | qty_scaled | unit_cost_minor |
|----|------|-----|------------------|-----------|-----------------|
| 1 | purchase | +10 | 16000 (bersih) | 10000000 | 1600000 |
| 2 | purchase | +10 | 17000 (bersih) | 10000000 | 1700000 |
| 3 | sale | -5 | 16499.999999999996 (keracunan float) | -5000000 | NULL |
| 4 | purchase | +4 | 16777.777777777778 (keracunan float) | 4000000 | NULL |

## Hasil scan

- rows 1-2: `exact_existing_evidence_present` — tidak pernah jadi kandidat (exact-presence guard)
- row 3: `scale_or_conflict_repair_candidate` **repair-eligible** (system-derived, quantity usable)
- row 4: `manual_owner_required` — purchase adalah input fact; replay tidak boleh mengarang harga beli

## Hasil plan (dua run, determinism proof)

- run1.planHash == run2.planHash == `a905db3fd2430788dae05c8a01ba9e65...` — byte-identical pada snapshot sama
- correction untuk movement 3: `unitCostMinor = 1650000`
  - verifikasi manual: state sebelum row = (10×1600000 + 10×1700000) / 20 = 33000000/20 = **1650000** persis
- movement 4 → manualRequired (tidak ada correction yang dikarang)
- proof hash per-row: sha256 canonical atas proof object (ordered inputs + numerator/denominator exact)

Draft output: `rehearsal-draft-run1.json` / `rehearsal-draft-run2.json` — DRAFT untuk owner
review, bukan artifact sah. Artifact final hanya lahir via seal dalam evidence window EM-6.

## Test suite

`tests/movement-cost-repair.test.ts` 15/15 hijau: exact-presence guard, eligibility sale/adjust/transfer/reversal,
manual-owner-required purchase + positive adjust, migration_convertible bersih, quantity legacy-convertible,
bundle_out v1 exclusion, downstream blocking, transfer pair consistency, moving average multi-purchase,
double-run determinism, scan hash/report consistency.

## Batas yang disengaja (sesuai kontrak)

- Tool tidak menulis apapun; EM-6/EM-7 wiring + artifact streaming validator + seal adalah slice berikutnya.
- `reconstructionEvidenceHash` membuktikan derivation, bukan kebenaran bisnis — owner tetap menyetujui artifact final.
