Tutup TOCTOU writer race di EM-7 berdasarkan R6-05 HIGH di docs/reviews/adversarial-review-round6-2026-12.md (baca dulu). Masalah: strict artifact validation EM-7 berjalan SEBELUM transaksi DDL/write-exclusion dimulai, sehingga writer lain bisa mengubah data di antara validasi dan transaksi — attestation naratif, bukan enforcement teknis. Repo: kasir-sendiri, base origin/main 706189c. Baca AGENTS.md, TDD.

SCOPE KEPEMILIKAN FILE:
- src/db/exact-money-em7-migration.ts (pemilik utama — lane lain dilarang menyentuh file ini)
- tests/exact-money-em7-migration.test.ts dan helper EM-7 terkait
- JANGAN sentuh file exact-money-em8/9/10 (milik lane lain), JANGAN sentuh operational runtime.

PEKERJAAN:
1. Pindahkan semantic validation + rebuild plan EM-7 ke dalam write-exclusion transaction/epoch: BEGIN IMMEDIATE (atau mekanisme single-writer lock SQLite yang tepat) harus dipegang SEBELUM validasi semantic snapshot dan selama rebuild, sehingga tidak ada celah writer lain menulis di antaranya.
2. Enforcement harus teknis, bukan attestation: test harus membuktikan bahwa writer kedua yang mencoba menulis selama window migration benar-benar ditolak/diblokir di level database, bukan hanya dicek dari artifact narasi.
3. Tambahkan regression test: concurrent writer attempt selama EM-7 → gagal/terblokir; migration tetap atomic; tidak ada partial state.
4. Jaga kompatibilitas interface preconditions yang ada (lane lain memakai pola canonical evidence yang sama) — perubahan internal, bukan breaking interface.

VERIFIKASI WAJIB: npm run verify hijau 100%. Commit bertahap. Jangan tanya owner. Selesaikan penuh.
