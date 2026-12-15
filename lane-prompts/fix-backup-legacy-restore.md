Kamu lane fix/backup-legacy-restore-path untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD (test gagal dulu), npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: tutup gap dari docs/reviews/backup-restore-e2e-audit-2026-12.md — backup chain kuat untuk same-schema v24, tapi BELUM ada jalur restore-backup-lama-ke-scratch-lalu-forward-migration yang teruji dan terintegrasi authenticity/custody evidence. Ini precondition disaster recovery nyata: owner bisa punya backup USB dari schema lama saat disaster.

IMPLEMENTASI: jalur restore resmi untuk backup schema lama: restore ke scratch database → verifikasi authenticity/integrity evidence → forward migration ke schema current → validasi invariant (money conservation, row counts, audit chain fingerprint) → baru expose sebagai restored. Fail-closed bila authenticity tidak bisa dibuktikan. Integrasikan dengan drill scripts (ops/owner-drill-automation) supaya jalur ini teruji otomatis.

SCOPE FILE: backup/restore modules + drill scripts + test terkait. JANGAN sentuh: exact-money migration logic internals, UI, fraud, piutang.