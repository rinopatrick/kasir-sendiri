Kamu lane chore/static-debt-r2 untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: lanjutkan burn-down exact-money static debt. Wave pertama sudah merged; masih ada 35 baselined entries (npm run check:exact-money-static menampilkan daftarnya). Target wave ini: minimal 10 entries berikutnya dihapus dari baseline melalui perbaikan nyata.

ATURAN KERAS: perbaikan harus mempertahankan exactness semantics — tidak boleh ada rounding atau silent conversion. no-unsafe-number-conversion artinya kamu harus membuktikan input tidak bisa fractional/overflow ATAU mengubah code path ke exact integer handling. no-implicit-factor-100 (misal posting.ts:718) artinya scaling factor harus eksplisit dan ter-dokumentasi invariant-nya.

SCOPE FILE: file yang berisi baseline entries saja. JANGAN sentuh: exact-money migration files, UI, fraud logic, server boot.

VERIFIKASI: npm run check:exact-money-static harus menunjukkan jumlah baseline turun; npm test hijau.