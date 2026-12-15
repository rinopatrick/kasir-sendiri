Buat final exact schema bootable berdasarkan R7-02 HIGH di docs/reviews/adversarial-review-round7-2026-12.md (baca + §6 blockers 2/5). Masalah: verifySchemaCoherence menolak schema selain SCHEMA_VERSION=23 (src/runtime/environment.ts:177-181) dan applyMigrations target 23 — database post-chain EM-10 (schema 905) ditolak boot dengan schema_newer_than_application. Operational outage hanya dipindahkan, belum ditutup. Repo: kasir-sendiri, base origin/main d6f6842. Baca AGENTS.md, TDD.

SCOPE KEPEMILIKAN FILE:
- src/runtime/*, boot/startup path, schema coherence/migration target logic, server startup
- backup/verify/drill schema-awareness (backup tooling yang memverifikasi schema)
- tests runtime/boot/backup terkait
- JANGAN sentuh src/db/exact-money-*.ts migration internals, payments/posting operational logic, drill continuity modules.

PEKERJAAN:
1. Putuskan dan implementasikan final schema contract: bagaimana runtime memperlakukan schema 901..905 (exact-money lane schemas) vs main schema v23. Database post-EM-10 harus bootable — runtime mengenali lane-schema final state sebagai valid, bukan schema_newer_than_application. Rancang kontraknya mengikuti dokumen desain exact-money yang ada di repo (docs/ — cari referensi EM chain schema versioning) supaya konsisten dengan intent arsitektur, bukan hack.
2. Buktikan dengan test: server/application startup + POS smoke (boot, open drawer, post sale, close) pada database yang sudah menjalani chain penuh EM-6..EM-10 — bukan hanya direct function smoke.
3. P0-5: backup/verify/drill production harus lane-schema-aware untuk 901..905 — tooling backup/verify tidak boleh menolak atau salah klasifikasi schema lane states.
4. npm run verify hijau 100%.

Commit bertahap. Jangan tanya owner — keputusan contract mengikuti dokumen desain repo; bila benar-benar ambigu pilih fails-closed dan dokumentasikan. Selesaikan penuh.
