Kamu lane ops/owner-drill-automation untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md + docs/runbooks/backup-key-custody.md + runbook production migration terbaru di docs/.

TUGAS: production migration window membutuhkan tindakan fisik owner (USB rotation, hardware drill, backup verification). Buat automation scripts yang meminimalkan langkah manual owner: (1) script pre-flight check lengkap yang owner jalankan sebelum window — verifikasi backup integrity, disk space, process inventory, artifact readiness, output PASS/FAIL per item; (2) script USB rotation helper — copy backup terbaru ke USB mount point dengan checksum verification; (3) script post-migration smoke check; (4) power-loss/crash drill runner yang bisa owner jalankan di hardware nyata. Semua scripts harus Windows-compatible (toko pakai Windows), dengan output bahasa Indonesia yang jelas untuk operator non-teknis.

SCOPE FILE: scripts/ops/*, tests untuk logic yang testable, docs/runbooks/. Jangan sentuh src/db migration internals.

ATURAN: logic inti harus punya test, npm run verify hijau, commit bertahap. Jangan tanya owner.
