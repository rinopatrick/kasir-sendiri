Kamu lane proof/positive-chain-e2e untuk repo kasir-sendiri, base origin/main (cbe3d65). Baca AGENTS.md dan docs/reviews/adversarial-review-round12-2026-12.md dulu — terutama bagian probe harness yang gagal.

KONTEKS: Round 12 membuktikan negative mutation probes pass (tampering ditolak di EM-6..EM-9 + activation + EM-10 control DDL, tanpa over-correction). TAPI positive chain tidak terbukti end-to-end: probe harness gagal meluncurkan evidence CLI slice em10, sehingga "positive chain tetap pass penuh" belum terbukti di HEAD. Tugasmu melengkapi bukti itu — ini satu-satunya blocker sign-off.

SCOPE:
1. Reproduksi kegagalan probe round-11/12: jalankan chain CLI produksi (bukan test helper) EM-6 evidence/migration → EM-7 → EM-8 → EM-9 → activation → EM-10 evidence → EM-10 retirement pada database file-backed baru di luar repo (atau temp dir), dengan audit anchor aktif. Identifikasi kenapa slice em10 tidak pernah diluncurkan di probe round-12 — apakah murni artefak script probe, atau defect nyata di CLI/produk.
2. Bila defect produk ditemukan: perbaiki dengan TDD (test gagal dulu). Bila artefak probe: buktikan dengan probe yang benar.
3. Deliverable utama: probe/script reproducible (tests/ atau scripts/ atau docs/evidence/) yang mengeksekusi positive chain lengkap end-to-end sampai retirement final commit, dengan output evidence per-slice. Dokumentasikan hasilnya di docs/reviews/positive-chain-proof-2026-12.md termasuk exact commands, artifact hashes, dan verdict per slice.
4. Negative mutation probes yang sudah ada harus tetap pass — jangan kendurkan enforcement apapun untuk membuat positive chain pass. Bila positive chain hanya bisa pass dengan melemahkan enforcement, STOP dan laporkan — itu berarti defect desain yang perlu keputusan owner.

ATURAN: verify (npm run verify) harus hijau. Commit bertahap dengan pesan jelas. Jangan sentuh file di luar scope exact-money CLI/migration/probe kecuali test terkait. Jangan tanya owner — dokumentasikan pertanyaan di laporan bila ada.
