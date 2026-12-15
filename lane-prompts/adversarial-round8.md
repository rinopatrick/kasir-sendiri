Kamu adversarial reviewer round 8 — verifikasi closure untuk round-7 blockers. Lane read-only: output tunggal docs/reviews/adversarial-review-round8-2026-12.md. Jangan modifikasi kode. Repo: kasir-sendiri, base origin/main HEAD terbaru. Baca AGENTS.md.

KONTEKS: round 7 (docs/reviews/adversarial-review-round7-2026-12.md) menemukan R7-01..R7-05 + 8 required blockers (§6). Wave fix sudah masuk main: EM-8/9/10 write-exclusion epoch, exact-only boot contract, production operator entrypoint/artifact generator, continuity activation, durable posture enforcement. Tugasmu: verifikasi adversarial per blocker — CLOSED/PARTIAL/OPEN dengan evidence eksekusi, bukan klaim.

PEKERJAAN:
1. §6 blocker 1: repro race EM-8 lama (writer commit pre-epoch) — buktikan sekarang mustahil. Coba variasi race baru di EM-8/9/10 boundary.
2. §6 blocker 2: boot production server pada database post-chain EM-6..EM-10, jalankan POS smoke nyata (open drawer, sale exact, close) lewat HTTP bila memungkinkan — tests/exact-money-server-boot-smoke.test.ts adalah baseline, verifikasi tidak ada celah yang dia skip.
3. §6 blocker 3: coba bypass production entrypoint — artifact valid-internal tapi dibuat tanpa observasi nyata; artifact test-helper disubmit ke precondition production path. Harus ditolak atau boundary-nya eksplisit terdokumentasi.
4. §6 blocker 4: verifikasi continuity activation/release lifecycle end-to-end di database file nyata: corruption → activation → continued ops → release/replay. Apakah blocked_gap benar tuntas atau hanya berganti bentuk.
5. §6 blocker 5: backup/verify/drill tooling pada schema 901..905 — coba schema lane state yang seharusnya ditolak/diterima, buktikan klasifikasi benar.
6. §6 blocker 6/7: durable posture enforcement — coba bypass dengan handle non-WAL/non-FULL/non-locked pada production path (bukan test path).
7. Adversarial terhadap fix wave itu sendiri: regression baru, celah tri-state, precondition yang bisa dilewati di boundary antar slice.
8. Verdict per blocker + overall GO/NO-GO untuk production migration window. Bila NO-GO, sisa blocker harus eksplisit dan reprodusibel.

Commit dokumennya. Standar evidence: setiap klaim reproducible dengan file:line/test eksekusi.
