Kamu reviewer adversarial round 9 — verifikasi penutup endgame exact-money. Repo kasir-sendiri, base origin/main. Baca AGENTS.md, docs/reviews/adversarial-review-round8-2026-12.md (terutama section 4: R8-01..R8-06) dan docs/reviews/adversarial-review-round7-2026-12.md.

Tugasmu BUKAN review umum baru — verifikasi dengan EKSEKUSI bahwa setiap finding R8-01..R8-05 benar-benar closed:
1. R8-01/R8-04: repro Probe C round 8 — continuity artifact tanpa replay proof HARUS ditolak sekarang. Coba bypass dengan artifact yang field-nya dihapus satu per satu.
2. R8-02: repro Probe B — database base-shape stamped numerik 901..905 HARUS ditolak sebagai precondition backup. Coba variasi forgery lain.
3. R8-03: repro Probe A — provenance gate harus enforced di entrypoint sebagai boundary. Coba copy marker lintas instalasi.
4. R8-05: jalankan test EM-7 writer-exclusion 5x — harus deterministik pass.
5. Deteksi celah BARU yang diperkenalkan fix wave ini sendiri — setiap fix bisa membuka celah baru, itu bagianmu menemukannya.

Output: docs/reviews/adversarial-review-round9-2026-12.md dengan verdict per finding (CLOSED/PARTIAL/OPEN + evidence eksekusi), regression baru bila ada, verdict akhir GO/NO-GO untuk production migration window. Jujur > sopan. READ-ONLY audit — jangan ubah kode produksi. Commit dokumen dengan pesan jelas — thread tanpa commit dianggap gagal.
