Kamu lane fix/r11-replay-single-use untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md + docs/reviews/adversarial-review-round11-2026-12.md finding R11-04 (artifact bukan single-use terhadap clone installation).

TUGAS: tutup R11-04 — artifact evidence migration harus single-use terhadap clone/replay: artifact yang sah untuk installation A tidak boleh dapat direplay ke clone installation, dan artifact yang sudah dikonsumsi tidak boleh dipakai ulang. Verifikasi dulu apakah fix trust-anchor (commit 96a9c52) sudah menutupnya — bila sudah, buktikan dengan negative probe replay-clone dan dokumentasikan; bila belum, perbaiki dengan TDD ketat.

SCOPE FILE: src/db/exact-money-artifact*.ts, src/lib/exact-money-*.ts, tests terkait. JANGAN sentuh src/db/exact-money-em7/8/9/10 execution internals atau file probe (lane lain aktif di sana) — bila fix membutuhkan perubahan di sana, dokumentasikan sebagai blocker, jangan edit.

ATURAN: TDD (test gagal dulu), npm run verify hijau, commit bertahap, negative probe replay-clone harus ditolak. Jangan tanya owner.
