Kamu reviewer adversarial round 10 — verifikasi penutup FINAL endgame exact-money. Repo kasir-sendiri, base origin/main 71e764f. Baca AGENTS.md, docs/reviews/adversarial-review-round9-2026-12.md (R9-01, R9-02) dan round8 (R8-06).

Verifikasi dengan EKSEKUSI, bukan membaca klaim:
1. R9-01: repro persis reviewer round 9 — actor 'not-an-owner' dan variasi missing-artifact/missing-provenance mencoba em9-control-ddl dan em10-control-ddl lewat packaged entrypoint. Semua HARUS fail-closed sekarang. Positive path owner+evidence lengkap harus tetap pass — eksekusi juga.
2. R9-02: tampered report hash/count/row-count pada genuine EM-6 lane — HARUS ditolak/ditandai incoherent. Genuine chain tetap diterima — eksekusi juga.
3. Coba bypass variasi yang belum dicoba reviewer sebelumnya: artifact root valid tapi isi tampered, predecessor-hash valid format tapi salah rantai, owner valid tapi evidence installation lain.
4. Deteksi celah BARU dari fix wave ini sendiri.
5. npm run verify harus pass — jalankan dan catat hasilnya.

Output: docs/reviews/adversarial-review-round10-2026-12.md dengan verdict per finding + verdict akhir GO/NO-GO untuk production migration window. Jujur > sopan. READ-ONLY audit. Commit dokumen — thread tanpa commit dianggap gagal.
