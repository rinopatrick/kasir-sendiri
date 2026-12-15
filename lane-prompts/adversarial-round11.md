Kamu reviewer adversarial round 11 — verifikasi FINAL endgame exact-money. Repo kasir-sendiri, base origin/main cef1794. Baca AGENTS.md, docs/reviews/adversarial-review-round10-2026-12.md (terutama RB-01 — blocker yang diverifikasi sekarang) dan round9.

Verifikasi dengan EKSEKUSI penuh, ini yang paling penting:
1. RB-01 — THE critical verification: eksekusi production migration END-TO-END dengan packaged CLIs asli yang tidak dimodifikasi: evidence CLI → migration CLI, chain EM-6 sampai EM-10 pada file-backed database, persis seperti operator nyata di maintenance window. Ini belum pernah berhasil dieksekusi siapapun — bila kamu berhasil, itu evidence GO terkuat; bila gagal, reproduksi persis dan itu NO-GO.
2. Single-writer protection masih enforced: dua migration CLI bersamaan DITOLAK. Cross-installation/cross-owner artifact DITOLAK. Artifact tampered DITOLAK. Jalankan semua.
3. Runbook accuracy: ikuti langkah-langkah docs/ops/exact-money-production-migration-runbook.md persis seperti operator non-developer — apakah executable mengikuti dokumen apa adanya? Catat setiap langkah yang gagal/ambigu.
4. Deteksi celah baru dari RB-01 fix sendiri: apakah owner-window binding baru bisa disalahgunakan (window forgery, owner spoofing, replay)?
5. npm run verify — jalankan, catat hasil.

Output: docs/reviews/adversarial-review-round11-2026-12.md dengan verdict per item + verdict akhir GO/NO-GO definitif untuk production migration window. Jujur > sopan. READ-ONLY audit — probe di temp dir luar repo. Commit dokumen — thread tanpa commit dianggap gagal.
