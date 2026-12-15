Kamu lane chore/static-debt-r3 untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: lanjutkan burn-down exact-money static debt. Wave r2 baru merged — jalankan npm run check:exact-money-static untuk daftar baseline terkini. Target: minimal 8 entries berikutnya dihapus melalui perbaikan nyata.

ATURAN KERAS sama: tidak boleh rounding/silent conversion; no-unsafe-number-conversion harus dibuktikan atau diubah ke exact integer path; factor-100 harus eksplisit.

SCOPE FILE: hanya file yang berisi baseline entries. JANGAN sentuh: exact-money migration files, UI browser files (ada lane a11y aktif), fraud logic, backup.