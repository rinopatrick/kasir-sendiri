Regenerate production migration operator runbook FINAL pada HEAD terbaru origin/main. Ini lane DOCS — jangan ubah src/tests. Repo: kasir-sendiri.

KONTEKS: semua blocker round-7 sudah diperbaiki di main (write-exclusion epoch EM-8/9/10, boot contract schema 905, production operator entrypoint, continuity activation, durable posture). Runbook sebelumnya (docs/ops/exact-money-production-migration-runbook.md) dibuat untuk HEAD lama dan memuat section PENDING yang sekarang sudah terjawab.

PEKERJAAN:
1. Audit runbook existing terhadap HEAD final: ganti semua section PENDING/stale dengan fakta current — entrypoint production nyata (bukan test helper), continuity activation implemented, durable posture enforced, boot contract schema lane states.
2. Final runbook harus executable oleh operator non-developer: preconditions checklist dengan perintah verifikasi artifact exact (hash/binding check), quiet window procedure, perintah entrypoint per slice EM-6..EM-10, go/no-go gates dengan kriteria observable, rollback/continuity procedure merujuk implementasi continuity activation nyata, post-migration verification (boot smoke POS).
3. Sertakan exactly: apa yang harus owner siapkan fisik (USB rotation, window timing, rollback decision points) — bagian yang tidak bisa dilakukan agent.
4. Verifikasi setiap command/path yang direferensikan benar-benar ada di repo pada HEAD ini.

Commit bertahap. Selesaikan penuh.
