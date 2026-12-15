Implementasikan fix R8-02 dari docs/reviews/adversarial-review-round8-2026-12.md (baca section 4 + Probe B di section 1 — repro ada di sana). Repo kasir-sendiri, base origin/main 514cfd2. Baca AGENTS.md, lifecycle TDD: test gagal dulu, implementasi, verify.

SCOPE KEPEMILIKAN FILE: backup lane schema validation/classification di src/db/, protected backup path, tests/backup-lane-schema.test.ts dan tests backup terkait. JANGAN sentuh: continuity drill/validation modules, provenance gate/entrypoint, exact-money migration internals.

Yang harus dicapai:
1. Database base-shape yang distamp 901..905 secara numerik saja TIDAK BOLEH diterima sebagai precondition backup — validasi lane shape/marker/report coherence (bukan cuma angka), ATAU label eksplisit schema_number_only/not_lane_verified yang ditolak sebagai precondition. Pilih berdasarkan apa yang benar secara domain; dokumentasikan.
2. Probe B repro tidak lagi pass — buktikan dengan negative test.
3. Positive path tetap hijau: database yang memang menempuh lane chain nyata tetap diterima.
4. npm run verify hijau penuh. Commit deliverables dengan pesan jelas — thread tanpa commits dianggap gagal.
