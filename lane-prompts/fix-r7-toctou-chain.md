Tutup writer race TOCTOU di EM-8/EM-9/EM-10 berdasarkan round 7 (docs/reviews/adversarial-review-round7-2026-12.md — baca R7-01, R7-04, R6-05 detail dan §6 blockers 1/6/7). Repo: kasir-sendiri, base origin/main d6f6842. Baca AGENTS.md, TDD: repro race dulu sebagai test gagal, baru fix.

BUKTI RACE YANG SUDAH DIREPRODUKSI reviewer: writer update commit SEBELUM BEGIN IMMEDIATE tapi setelah validation/snapshot, migration tetap commit, durable final kembali ke nilai stale — data-loss race. EM-9 activation validation sebelum lock (src/db/exact-money-em9-cutover.ts:164-176); EM-10 validation/readiness sebelum lock (src/db/exact-money-em10-retirement.ts:531-534).

SCOPE KEPEMILIKAN FILE:
- src/db/exact-money-em8-*.ts, exact-money-em9-*.ts, exact-money-em10-*.ts
- tests/exact-money-em*.test.ts + helpers terkait
- JANGAN sentuh src/runtime/*, boot, server, payments/posting, drill/continuity modules, entrypoint tooling.

PEKERJAAN:
1. EM-8: validation + credit snapshot/plan + rebuild dalam SATU write-exclusion epoch (BEGIN IMMEDIATE atau setara) — pola yang sudah terbukti di EM-7 pasca round-6. Tambahkan deterministic race regression test pada customer_credit_policies yang membuktikan race lama mustahil: writer yang commit sebelum epoch tidak bisa menyebabkan stale rebuild.
2. EM-9/EM-10: pindahkan precondition validation ke dalam write-exclusion epoch yang sama dengan execution, ATAU buktikan kontrol setara secara rigor di test (prefer: pindahkan ke dalam epoch).
3. R7-04: enforce durable posture di EM-10 execution boundary — reject non-WAL/non-FULL/non-process-locked handles; in-memory handle hanya boleh untuk test lewat path eksplisit yang tidak bisa dipakai production entrypoint.
4. Semua exact-money tests + full npm run verify hijau 100%.

Commit bertahap. Jangan tanya owner. Selesaikan penuh.
