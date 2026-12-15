Jadikan runtime operasional exact-only berdasarkan temuan R6-02 HIGH di docs/reviews/adversarial-review-round6-2026-12.md (baca dulu). Masalah: bila EM-10 retirement dieksekusi, operasi inti toko (buka/tutup drawer, catalog/stock read, sale posting, payment allocation) masih menulis/membaca kolom legacy yang dihapus — outage total. Repo: kasir-sendiri, base origin/main 706189c. Baca AGENTS.md, TDD, verify hijau.

SCOPE KEPEMILIKAN FILE:
- src/payments.ts, src/posting.ts, src/server/*, read models/catalog/stock/drawer operational code, client bila perlu
- tests operasional terkait (payments/posting/server/drawer/catalog/stock)
- tests/exact-money-em10-runtime.test.ts boleh kamu perkuat untuk smoke operasional post-retirement, tapi JANGAN mengubah src/db/exact-money-*.ts (milik lane lain)
- Main schema migration: hanya jika benar-benar tak terhindarkan, gunakan user_version v24 saja. Idealnya nol — kolom exact sudah ada.

PEKERJAAN:
1. Inventarisasi semua read/write operational path yang masih bergantung pada kolom legacy numeric money/qty yang di-retire EM-10 (baca daftar retired objects di src/db/exact-money-em10-retirement.ts).
2. Alihkan semua path itu ke kolom/authority exact-only, menjaga behavior identik di pre-retirement schema (dual schema state sekarang). Test regression operasional harus tetap hijau.
3. Tambahkan post-retirement smoke test nyata: setelah chain EM-6..EM-10 dieksekusi pada satu database, bukti operasional inti (open drawer, post sale exact, payment allocation, close drawer, catalog read, stock read) berfungsi tanpa legacy columns. Ikuti pola tests/exact-money-em10-runtime.test.ts yang ada; perkuat, jangan diganti total.
4. Tidak boleh ada silent fallback ke legacy numeric — static guard check:exact-money-static harus tetap hijau.

VERIFIKASI WAJIB: npm run verify hijau 100% sebelum commit final. Commit bertahap. Jangan tanya owner. Selesaikan penuh.
