Kamu lane `post-migration-static-guard-zero-baseline-closeout`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; implementation serial, TDD, `npm run verify`; commit di branch, dilarang push.

PRECONDITION: lane 01-06 selesai. Produksi schema `905` retired, smoke/backup final pass. Tujuan lane ini adalah memastikan 66 baseline debt entries benar-benar turun ke nol atau seluruh sumbernya telah direclassify secara sah sehingga scanner tidak lagi membutuhkan baseline debt.

SCOPE:
- `scripts/check-exact-money-static.ts`, `scripts/write-exact-money-static-baseline.ts`, `scripts/exact-money-static-baseline.json`
- `tests/exact-money-static.test.ts` dan fixtures static seeds.
- `docs/reviews/static-debt-payoff-plan-2026-12.md` boleh diupdate menjadi status final/as-built.
JANGAN mengubah business runtime/schema migration. Bila menemukan compatibility branch yang tertinggal, stop dan kembalikan sebagai blocker lane pemilik; jangan memperluas scope diam-diam.

PEKERJAAN:
1. Audit scanner output dengan `--no-baseline` dan baseline committed. Bandingkan dengan 66 entries awal dan hasil lane 01-06. Tidak boleh ada stale/expired baseline entries.
2. Tambahkan/perkuat test bahwa clean repo membutuhkan zero baselined entries untuk dua rule payoff (`no-em10-retired-column-reference`, `no-new-real-money-column`) sambil tetap mempertahankan ratchet untuk rules lain.
3. Pertahankan detector efficacy: seeded violations untuk REAL column, retired column reference, legacy-only movement write, unsafe conversion, parseFloat, epsilon, factor-100, dan canonical-json bigint harus tetap gagal.
4. Regenerate final baseline resmi. Target akhir normal adalah `entries: []`; bila masih ada entries, setiap satu harus memiliki justifikasi owner-approved baru dan tidak boleh merupakan 66 debt lama dengan fingerprint sama.
5. Update docs payoff plan dengan final status: resolved count, reclassified count jika ada, commit/lane references, residual risk.
6. Jalankan `node scripts/check-exact-money-static.ts`, focused static tests, dan `npm run verify` penuh.

RISIKO: MEDIUM. Bahaya utama adalah “memperbaiki” angka dengan melemahkan guard. Itu dilarang. Resolusi sah hanya: compatibility dihapus, historical/controlled construct direclassify dengan ADR dan scanner scope yang sempit, atau guard dibuat lebih precise tanpa kehilangan seeded detection.

DEPENDENCY: terakhir setelah semua cluster lanes.

OUTPUT: zero/lowest justified baseline, scanner tetap kuat, docs status final, verify hijau.
