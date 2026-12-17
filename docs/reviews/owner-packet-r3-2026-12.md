# Changelog owner decision packet r3 — 2026-12

## Ringkasan

`docs/ops/owner-decision-packet-2026-12.md` direvisi untuk evidence scaling baru. D2 tidak lagi menawarkan “rehearsal vs accepted-risk monolitik”. Bukti menunjukkan chain monolitik **tidak finite** pada skala produksi ±2,9 juta sales.

## Perubahan

1. D2 ditulis ulang total:
   - EM6 gagal deterministic `RangeError: Invalid string length` pada 100k/250k sales.
   - EM6 fatal heap out-of-memory / exit 134 pada 500k sales.
   - Lower-bound evidence-only ±81–84 menit pada 2,9M sales melampaui budget efektif 58 menit.
2. Framing baru D2 adalah **archive-cutoff + rehearsal** sebagai satu-satunya jalur viable.
3. Keputusan owner tertulis sekarang mencakup:
   - cutoff length 6 vs 13 vs 24 bulan, dengan tradeoff operational need vs volume;
   - acceptance federated historical reporting;
   - acceptance unfreeze implementation untuk EM6 streaming dan lane-11 self-poisoning;
   - target kalender yang menghindari musim anak sekolah dan mempertimbangkan Lebaran.
4. Ringkasan signature owner diperbarui: production tetap NO-GO sampai keputusan owner, dua blocker, rehearsal archive-cutoff, dan runbook archive-cutoff final PASS.
5. `docs/ops/production-readiness-final-report-2026-12.md` diperbarui pada verdict awal, verdict matrix timing, owner action checklist, dan cross-reference rehearsal.

## Sumber evidence

- `docs/reviews/migration-scaling-curve-2026-12.md`
- `ops/migration-scaling-curve-2026-12/`
- `docs/ops/archive-cutoff-migration-design-2026-12.md`

## Catatan freeze

Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Perubahan ini docs-only dan tidak mengimplementasikan EM6 streaming, lane-11, archive bridge, atau runbook baru.
