Implementasikan fix R8-03 + R8-05 dari docs/reviews/adversarial-review-round8-2026-12.md (baca section 4 + Probe A di section 1). Repo kasir-sendiri, base origin/main 514cfd2. Baca AGENTS.md, lifecycle TDD.

SCOPE KEPEMILIKAN FILE: production migration entrypoint/wrapper di src/db/ atau src/lib/, provenance gate enforcement, exact-money provenance marker validation, tests/exact-money-em7* (khusus R8-05 flaky test). JANGAN sentuh: continuity drill validation internals, backup lane schema validation.

Yang harus dicapai:
1. R8-03: production migration wrapper/entrypoint menjalankan provenance gate sebagai boundary WAJIB — marker copyable tidak cukup. Bila evidence authenticity memang security boundary: tambahkan signing/key binding. Bila tidak: dokumentasikan eksplisit bahwa marker hanya anti-test-helper bukan anti-forgery, dan gate entrypoint tetap enforced. Putuskan berdasarkan domain truth, dokumentasikan keputusan.
2. R8-05: perbaiki flaky test EM-7 writer-exclusion — assertion berbasis outcome interval/coverage/lock state dalam window, bukan timestamp transition pertama. Test harus deterministik pass berulang (jalankan 5x untuk bukti).
3. npm run verify hijau penuh. Commit deliverables dengan pesan jelas — thread tanpa commits dianggap gagal.
