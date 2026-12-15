Implementasikan fix R8-01 + R8-04 dari docs/reviews/adversarial-review-round8-2026-12.md (baca section 4 dan probes section 1 dulu — repro steps ada di sana). Repo kasir-sendiri, base origin/main 514cfd2. Baca AGENTS.md, patuhi lifecycle TDD: negative test gagal dulu, implementasi, verify.

SCOPE KEPEMILIKAN FILE: modul continuity drill/validation/release di src/db/ dan src/lib/, exact-money continuity precondition validation, tests continuity/drill terkait. JANGAN sentuh: backup lane schema validation, provenance gate/entrypoint migration, tests/exact-money-em7*.

Yang harus dicapai:
1. R8-01: validator continuity precondition WAJIB menolak artifact tanpa fields activation, operation, enforcement, replayMerge, release, finalPrimary — sama seperti real drill assertions. Negative test per field yang dihapus satu per satu.
2. R8-04: replay verifier/engine produksi yang membaca journal/database state nyata dan menghasilkan proof terstruktur. Release activation memvalidasi proof itu, bukan sekadar keberadaan audit success. Drill artifact tanpa replay proof nyata harus ditolak.
3. Repro Probe C dari review harus tidak lagi pass setelah fix — buktikan dengan test.
4. npm run verify hijau penuh. Commit deliverables dengan pesan jelas — thread tanpa commits dianggap gagal.
