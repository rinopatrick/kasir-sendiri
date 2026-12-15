Kamu lane audit/adversarial-round13 — VERIFIKASI PENUTUP FINAL exact-money endgame. Base origin/main 0102aad. READ-ONLY terhadap kode; probes di %TEMP%\kasir-r13-* di luar repo. Baca AGENTS.md.

KONTEKS: positive chain kini PASS end-to-end (docs/reviews/positive-chain-proof-2026-12.md — chain CLI produksi EM-6 sampai EM-10 retired, user_version 905, integrity+FK ok). Round 12 NO-GO-nya terkonfirmasi artefak probe harness. Semua fix round 6-11 sudah merged.

TUGAS: audit adversarial penutup — ini gate terakhir sebelum production migration window.
1. Verifikasi independen klaim positive-chain-proof: reproduksi chain-nya sendiri di %TEMP% dengan CLI produksi (bukan copy paste dokumen) — scripts/prove-exact-money-positive-chain.ts boleh dipakai tapi WAJIB verifikasi output vs klaim aktual database.
2. Bypass attempts final: canonical artifact validation, owner-window binding, write-exclusion, durable posture, continuity gates — coba tembus masing-masing minimal 1 mutasi.
3. Cari celah BARU yang mungkin diperkenalkan wave fix 6-12 (regression-of-fix pattern).
4. Verdict final eksplisit: GO / NO-GO untuk production migration window, dengan daftar syarat bila GO bersyarat.

OUTPUT: docs/reviews/adversarial-review-round13-2026-12.md, commit di branch lane. Jangan tanya owner.