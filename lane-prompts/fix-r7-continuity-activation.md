Tutup continuity blocked_gap berdasarkan round 7 §6 blocker 4 dan R6-09 detail di docs/reviews/adversarial-review-round7-2026-12.md. Saat ini drill continuity test sendiri menyatakan activation/enforcement belum implemented dan production continuity not proven (tests/drill/drill-evidence.test.ts:103-117). Repo: kasir-sendiri, base origin/main d6f6842. Baca AGENTS.md, TDD.

SCOPE KEPEMILIKAN FILE:
- drill/continuity modules + tests/drill/*
- wiring ke migration precondition HANYA lewat interface artifact yang sudah ada (jangan ubah exact-money migration internals)
- JANGAN sentuh runtime/boot, exact-money-em*.ts, payments/posting, entrypoint tooling.

PEKERJAAN:
1. Implementasikan continuity activation/release yang sebenarnya: continuity mode bisa diaktifkan saat primary storage gagal/corrupt dalam drill, operasi berjalan dalam mode continuity, dan release kembali ke primary dengan replay/merge yang terbukti benar — bukan lagi blocked_gap.
2. Drill continuity production-grade pada database file nyata: corruption/loss simulation → activation → continued operation (sale posting dasar) → release/recovery → evidence canonical yang ter-binding.
3. Hubungkan sebagai executable evidence: artifact continuity drill yang pass harus memenuhi gate precondition yang sudah ada (sesuai pola R6-09 yang sudah masuk main) sehingga statusnya bukan sekadar naratif.
4. Update test yang menyatakan 'not implemented' menjadi implementasi nyata — jangan hapus assertion honesty, ganti dengan bukti.
5. npm run verify hijau 100%.

Commit bertahap. Jangan tanya owner. Selesaikan penuh.
