Sediakan production operator entrypoint/artifact generator final untuk EM-6..EM-10 berdasarkan R7-03 HIGH di docs/reviews/adversarial-review-round7-2026-12.md (baca + §6 blocker 3). Masalah: canonical evidence saat ini self-attested — validator membuktikan integrity, bukan bahwa observasi/check benar-benar terjadi. Test helper dilarang sebagai production tooling (runbook docs/ops/exact-money-production-migration-runbook.md:40,199-208 — baca). Repo: kasir-sendiri, base origin/main d6f6842. Baca AGENTS.md, TDD.

SCOPE KEPEMILIKAN FILE:
- File BARU: operator entrypoint (mis. src/db/exact-money-operator-entrypoint.ts atau cli equivalent sesuai pola repo) + artifact generator modules
- tests untuk entrypoint/generator
- JANGAN sentuh src/db/exact-money-em*.ts migration internals, runtime/boot, drill/continuity implementation modules, payments/posting.

PEKERJAAN:
1. Implementasikan production entrypoint yang menjalankan observasi/check NYATA dan menghasilkan canonical artifacts dengan binding penuh: installation identity, schema version hash-locked, execution window, actor/audit identity, backup/restore-drill linkage, stopped-process observation yang benar-benar dilakukan tool (bukan diisi operator), two-process writer rehearsal nyata, continuity procedure, owner attestation capture.
2. Entrypoint menolak berjalan bila preconditions fisik tidak terpenuhi (mis. writer lain aktif, backup tidak ada/fresh) — fails-closed by construction, bukan checklist naratif.
3. Test helper existing (tests/helpers/exact-money-em7-execution-evidence.ts dsb) tetap untuk test; pastikan validator dapat membedakan artifact generator-production vs test — dan migration precondition path production hanya menerima artifact dari generator production (bila belum enforceable sekarang, dokumentasikan persis boundary-nya sebagai gate eksplisit dalam output artifact metadata).
4. Test end-to-end: entrypoint dijalankan pada database file nyata menghasilkan artifact bundle yang diterima validator EM-7..EM-10 tanpa modification.
5. npm run verify hijau 100%.

Commit bertahap. Jangan tanya owner. Selesaikan penuh.
