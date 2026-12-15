Implementasikan fix R9-02 dari docs/reviews/adversarial-review-round9-2026-12.md. Repo kasir-sendiri, base origin/main 220194a. Baca AGENTS.md, lifecycle TDD.

SCOPE KEPEMILIKAN FILE: backup lane classifier/validator di src/db/, report/column evidence validation, tests backup lane terkait. JANGAN sentuh: exact-money-production-migration.ts entrypoint, continuity modules, provenance gate.

Masalah: report rows dan column evidence rows tidak immutable — valid-hex target hash/count/row-count dapat diubah tanpa mengubah classification atau backup acceptance. Validator presence/format-level, bukan semantic.

Yang harus dicapai:
1. Validator memvalidasi isi semantically: hash/count/row-count harus coherent terhadap database state aktual (rekalkulasi atau cross-check), bukan sekadar format valid. Atau/tambahan: immutable triggers untuk report/column evidence bila evidence dimaksudkan durable — putuskan berdasarkan domain truth, dokumentasikan.
2. Negative test: tampered report hash/count/row-count pada genuine EM-6 lane HARUS mengubah acceptance — ditolak atau ditandai incoherent.
3. Positive path: genuine lane chain tetap diterima.
4. Update klaim dokumentasi backup coherence agar sesuai enforcement aktual — tidak over-claim anti-forgery.
5. npm run verify hijau penuh. Commit deliverables — thread tanpa commits dianggap gagal.
