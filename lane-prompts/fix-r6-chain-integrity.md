Perbaiki integritas chain exact-money berdasarkan temuan adversarial round 6 (docs/reviews/adversarial-review-round6-2026-12.md). Baca review itu dulu, terutama R6-01, R6-03, R6-04. Repo: kasir-sendiri, base origin/main 706189c. Baca AGENTS.md dan patuhi lifecycle TDD: test gagal dulu, implementasi, verify.

SCOPE KEPEMILIKAN FILE (jangan sentuh di luar ini kecuali test terkait):
- src/db/exact-money-em8-*.ts, exact-money-em9-*.ts, exact-money-em10-*.ts
- src/db/exact-money-em7-migration.ts HANYA jika diperlukan untuk precondition interface (koordinasi minimal)
- tests/exact-money-em*.test.ts dan tests/helpers/exact-money-*.ts
- JANGAN sentuh: src/payments.ts, src/posting.ts, src/server/*, read model operasional (milik lane lain)
- JANGAN tambah main schema migration (user_version v24+ terlarang di lane ini)

PEKERJAAN:
1. R6-01 HIGH: perbaiki collision schema-version EM-8/EM-9/EM-10 sehingga chain bisa dieksekusi berurutan pada satu database. Tambahkan end-to-end integration test yang mengeksekusi EM-6→EM-7→EM-8→EM-9→EM-10 berurutan pada satu database file dan membuktikan final state coherent.
2. R6-03 HIGH: EM-10 tidak boleh menghapus split_provenance dan split_provenance_evidence_hash. Default keputusan owner (sudah didokumentasikan di review): provenance DIPERTAHANKAN permanen. Hapus kedua objek itu dari daftar retired objects dan tambahkan test bahwa keduanya survive retirement.
3. R6-04 HIGH: hilangkan kemampuan bare hex hash lulus precondition di EM-8/EM-9/EM-10. Terapkan canonical byte-level artifact validation seperti pola EM-7 (tests/helpers/exact-money-em7-execution-evidence.ts): artifact canonical di disk, hash ter-binding ke installation + schema version + execution window + freshness. Buat helper canonical evidence untuk EM-8/9/10 mengikuti pola EM-7, dan perbaiki semua test EM-8/9/10 yang sekarang memakai bare hash.
4. Semua test exact-money yang menyentuh precondition slices ini harus hijau dengan model baru.

VERIFIKASI WAJIB sebelum commit final: npm run verify (typecheck + static guard + full test suite) harus hijau 100%. Commit bertahap dengan pesan jelas. Jangan tanya owner — default decisions sudah ada di review section 4. Selesaikan sampai verify hijau penuh.
