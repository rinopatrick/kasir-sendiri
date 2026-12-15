Regenerate operator runbook production migration di HEAD final sesuai R8-06 (docs/reviews/adversarial-review-round8-2026-12.md section 4 item 6). Repo kasir-sendiri, base origin/main. Baca AGENTS.md dan runbook existing docs/ops/exact-money-production-migration-runbook.md.

Yang harus benar kali ini — kegagalan round 8 adalah runbook ditargetkan ke HEAD basi (ff887f5 bukan bc1d7e8):
1. Verifikasi HEAD aktual dengan git rev-parse HEAD dan cantumkan eksplisit di dokumen — targetkan ke commit yang kamu checkout SEKARANG, dan state dengan jelas bahwa dokumen hanya valid di commit itu.
2. Semua section PENDING/stale diganti fakta current: exact CLI invocation per slice (EM-6..EM-10), provenance gate step (sekarang enforced — baca implementasinya), continuity evidence semantics (replay proof wajib — baca implementasi barunya), backup lane classification (post R8-02), stop/go gates.
3. Executable oleh operator non-developer: setiap command diverifikasi benar-benar ada dan jalan (jalankan --help atau dry-run bila aman).
4. Matriks capability machine-generated atau minimal diverifikasi terhadap kode current, bukan copy historis.
5. Daftar persiapan fisik owner: maintenance window decision, USB rotation, hardware drill.
Commit dokumen dengan pesan jelas — thread tanpa commit dianggap gagal.
