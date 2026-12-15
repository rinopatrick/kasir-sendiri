Kamu reviewer adversarial round 12 — verifikasi FINAL endgame exact-money. Repo kasir-sendiri, base origin/main 96a9c52. Baca AGENTS.md, docs/reviews/adversarial-review-round11-2026-12.md (item 2/4 — circular validation yang diverifikasi sekarang).

Verifikasi dengan EKSEKUSI:
1. Repro semua attack round 11 — SEMUA harus fail-closed sekarang: artifact rebound ke owner lain, acceptedBy='not-an-owner', window diganti konsisten, EM-6 dengan ownerAccepted=false/remainingWriterCount=99/idleObservationSeconds=0/reverseSqlRollback=true/singleWriter=false. Jalankan persis metodologi probe round 11.
2. Positive chain end-to-end EM-6..EM-10 dengan packaged CLIs asli harus TETAP pass — eksekusi penuh seperti probe round 11 item 1. Ini bukti tidak ada over-correction.
3. Anchor validation: coba bypass baru yang dimungkinkan desain anchor — tamper owner registry, tamper operator-recorded window, replay artifact di clone byte-identical.
4. npm run verify — jalankan, catat.
5. Deteksi celah baru dari anchor fix sendiri.

Output: docs/reviews/adversarial-review-round12-2026-12.md + verdict akhir GO/NO-GO definitif. Jujur > sopan. READ-ONLY — probe di temp dir luar repo. Commit dokumen — thread tanpa commit dianggap gagal.
