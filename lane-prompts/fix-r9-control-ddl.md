Implementasikan fix R9-01 dari docs/reviews/adversarial-review-round9-2026-12.md (baca section temuan R9-01 — repro lengkap ada di sana). Repo kasir-sendiri, base origin/main 220194a. Baca AGENTS.md, lifecycle TDD: negative test gagal dulu, implementasi, verify.

SCOPE KEPEMILIKAN FILE: src/db/exact-money-production-migration.ts, tests entrypoint/migration produksi terkait. JANGAN sentuh: backup lane validator/classifier, continuity modules.

Masalah: control-DDL steps (em9-control-ddl, em10-control-ddl) di packaged entrypoint memutasi schema TANPA artifact root, provenance gate, dan owner verification — actor literal 'not-an-owner' berhasil 903→904→905 status pass.

Yang harus dicapai:
1. Control-DDL steps menempuh boundary yang sama dengan migration steps: artifact root wajib, provenance gate enforced, actor terverifikasi sebagai owner aktif.
2. Negative tests membuktikan: non-owner / missing artifact / missing provenance TIDAK dapat menjalankan control DDL melalui packaged entrypoint — persis repro reviewer, sekarang harus fail-closed.
3. Positive path: owner dengan evidence lengkap tetap bisa — baca bagaimana migration steps memvalidasi dan terapkan konsisten.
4. Perhatikan juga temuan runbook: dua CLI produksi bersama memicu gate fail-closed — pastikan desainmu tidak menambah kebingungan operasional; dokumentasikan cara pakai yang benar di output usage.
5. npm run verify hijau penuh (baseline 1566/1566). Commit deliverables — thread tanpa commits dianggap gagal.
