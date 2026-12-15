Kamu lane fix/positive-chain-packaged untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, patuhi TDD.

KONTEKS: adversarial round-14 (docs/reviews/adversarial-review-round14-2026-12.md) memverifikasi kedua bypass round-13 CLOSED, TAPI menemukan positive-chain packaged proof (scripts/prove-exact-money-positive-chain.ts) MERAH di HEAD sekarang. Baca section itu di review round-14 untuk detail kegagalan persisnya.

TUGAS:
1. Reproduksi kegagalan packaged proof di HEAD. Tentukan akar masalahnya dengan jujur: (a) artefak harness — probe script tidak mengikuti perubahan implementation surface (migration chain, CLI flags, schema contract), atau (b) REGRESI PRODUK nyata yang diperkenalkan merge-trigger-hardening/replay-single-use — kalau ini, ini blocker production sesungguhnya.
2. Bila (a): perbaiki probe harness mengikuti interface produksi current — ingat harness adalah bukti sign-off, jadi harus menempuh path CLI produksi asli, bukan jalan pintas. Bila (b): perbaiki produknya dengan TDD — test gagal dulu.
3. Target akhir: positive chain pass end-to-end di HEAD dengan semua enforcement aktif (signing key, file-instance binding, durable posture).
4. npm run verify hijau penuh sebelum selesai. Commit bertahap.
