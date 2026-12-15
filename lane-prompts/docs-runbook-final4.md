Perbaiki defect operasional runbook yang ditemukan round 11 (docs/reviews/adversarial-review-round11-2026-12.md item 3). Repo kasir-sendiri, base origin/main 96a9c52. Baca AGENTS.md dan docs/ops/exact-money-production-migration-runbook.md.

Defect yang harus ditutup:
1. Target-commit instruction kontradiktif pada commit dokumentasi anak — rapikan ke satu sumber kebenaran commit.
2. Placeholder $ApprovedBy salah/menyesatkan — ganti dengan mekanisme owner approval yang benar sesuai implementasi trust-anchor BARU (baca src/db/exact-money-production-migration.ts dan anchor validation pasca fix — bagaimana owner+window anchor diverifikasi sekarang).
3. Schema JSON EM-8 mapping/transition tidak diberikan — tambahkan schema/contoh konkret executable.
4. Klaim artifact immutable/integrity lebih kuat dari enforcement aktual — align dengan kenyataan pasca trust-anchor fix, termasuk threat-model honesty tentang apa yang tidak bisa dibuktikan vs host attacker.
5. Update target HEAD ke commit current (verifikasi git rev-parse HEAD).
6. Setiap command diverifikasi executable. Operator non-developer harus bisa mengikuti apa adanya.
Commit dokumen — thread tanpa commit dianggap gagal.
