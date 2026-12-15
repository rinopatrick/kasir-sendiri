Regenerate production migration operator runbook sesuai R6-10 MEDIUM dari docs/reviews/adversarial-review-round6-2026-12.md: runbook sekarang stale terhadap HEAD dan memuat fakta yang sudah salah. Repo: kasir-sendiri, base origin/main ff887f5. Ini lane DOCS — jangan ubah src/ atau tests/.

PEKERJAAN:
1. Baca runbook operator yang ada (docs/ops/ atau docs/ terkait production migration), lalu audit setiap fakta teknisnya terhadap current HEAD ff887f5: schema version final (v23+), chain EM-6..EM-10 pasca fix round-6 (canonical artifact validation, schema numbering, provenance preservation), drill evidence model, security posture (bind policy, TLS/cookie contract), exact-only runtime state.
2. Regenerate runbook lengkap: preconditions checklist, quiet window procedure, execution steps per slice dengan evidence canonical yang harus ada, go/no-go gates, rollback/continuity procedure, post-migration verification. Semua fakta harus akurat terhadap HEAD — tidak ada claim basi.
3. Tandai eksplisit section yang bergantung pada drill-continuity precondition wiring yang masih in-flight (R6-06/R6-09) sebagai PENDING dengan kriteria finalnya, supaya runbook bisa di-touch-up cepat saat wave itu masuk tanpa regen total.
4. Sertakan verification procedure: bagaimana operator membuktikan setiap precondition artifact valid (hash check, binding check) sebelum window.

VERIFIKASI: dokumen konsisten internal, semua referensi file/command ada di repo. Commit bertahap. Selesaikan penuh.
