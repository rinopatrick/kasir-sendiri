Kamu lane `fix/r11-replay-single-use-r2` untuk repo kasir-sendiri, base `origin/main` terbaru. Baca `AGENTS.md` + `docs/reviews/adversarial-review-round11-2026-12.md` finding R11-04 (artifact bukan single-use terhadap clone installation) dan `docs/reviews/adversarial-review-round12-2026-12.md` bagian clone replay.

KONTEKS TAMBAHAN: lane pertama `fix/r11-replay-single-use` gagal sebelum sesi agent benar-benar mulai (`Pi RPC new_session timed out`), jadi tidak ada signal teknis dari kegagalan itu. Ini dispatch pengganti yang sah, bukan retry buta.

TUGAS: tutup R11-04 — artifact evidence migration harus single-use terhadap clone/replay:
1. artifact yang sah untuk installation A tidak boleh dapat direplay ke clone installation/database copy independen;
2. artifact yang sudah dikonsumsi tidak boleh dipakai ulang untuk migration kedua;
3. verifikasi dulu apakah trust-anchor commit `96a9c52` sudah menutup sebagian/seluruh masalah — buktikan dengan negative probe replay-clone dan replay-after-consume yang dieksekusi nyata;
4. bila belum tertutup, perbaiki dengan TDD ketat (test gagal dulu) tanpa melemahkan enforcement existing.

SCOPE FILE: `src/db/exact-money-artifact*.ts`, `src/lib/exact-money-*.ts`, migration/evidence validation surface yang directly diperlukan, `tests/*exact-money*`, dan dokumentasi evidence singkat di `docs/reviews/` bila perlu. JANGAN sentuh `src/db/exact-money-em7/8/9/10` execution internals atau file probe yang tidak wajib — lane lain aktif di area exact-money. Bila fix mustahil tanpa menyentuh internals itu, STOP dan dokumentasikan blocker di laporan/commit; jangan edit spekulatif.

DELIVERABLE: commit bertahap berisi repro negative tests, implementasi (bila perlu), dan ringkasan bukti replay-clone/replay-after-consume ditolak. `npm run verify` harus hijau penuh. Thread tanpa commit dianggap gagal. Jangan tanya owner; catat keputusan/pertanyaan di laporan bila ada.
