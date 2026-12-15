Kamu lane `audit/docs-drift-r2` untuk repo kasir-sendiri, base `origin/main` terbaru — READ-ONLY terhadap kode produksi. Baca `AGENTS.md`.

KONTEKS: lane pertama `audit/docs-drift` gagal sebelum sesi agent benar-benar mulai (`Pi RPC new_session timed out`), jadi ini dispatch pengganti yang sah, bukan retry buta. `docs/runbook-final-v4` baru saja merged ke `main`; audit harus memakai HEAD terbaru, bukan asumsi lama.

TUGAS: audit drift dokumentasi-vs-kode. Untuk setiap dokumen operasional kritis (runbooks, decisions aktif, AGENTS instructions): verifikasi klaim faktual terhadap kode HEAD — schema version, nama file/command, gate status, procedure steps. Klasifikasi ACCURATE / STALE-minor / STALE-major / WRONG. Output `docs/reviews/docs-drift-audit-2026-12.md`: tabel per-dokumen + daftar yang harus di-regenerate/diarsipkan + proposal arsip (jangan pindahkan file). Prioritaskan exact-money production migration runbook, adversarial rounds terbaru, backup/recovery operations, dan CI/dev instructions bila ada.

OUTPUT: dokumen audit saja. Jangan ubah file lain. Jangan tanya owner. Thread tanpa commit dianggap gagal.
