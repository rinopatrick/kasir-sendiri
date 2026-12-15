Kamu lane chore/exact-static-debt untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md + jalankan npm run check:exact-money-static untuk melihat ~40 baselined legacy debt entries.
TUGAS: burn down baselined static debt — ganti konversi Number() unsafe menjadi exact-money-safe patterns established di repo. Target minimal 50% entries, ideal semua; hapus entry yang diperbaiki dari baseline.
BATASAN: commit per file/cluster kecil. JANGAN ubah behavior — pure type-safety refactor; entry yang butuh behavior change di-skip + didokumentasikan. Jangan sentuh src/db/exact-money-em* migration files.
ATURAN: test existing tetap hijau (bukti no behavior change), npm run verify + check:exact-money-static hijau dengan baseline menyusut. Jangan tanya owner.
