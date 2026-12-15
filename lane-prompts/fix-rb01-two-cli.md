Implementasikan fix RB-01 — blocker terakhir production executability — dari docs/reviews/adversarial-review-round10-2026-12.md (baca section RB-01 dan metodologi probe — repro lengkap di sana). Repo kasir-sendiri, base origin/main 7308a41. Baca AGENTS.md, lifecycle TDD: repro test gagal dulu, implementasi, verify.

Masalah inti: migration produksi end-to-end TIDAK executable dengan packaged CLIs:
- Artifact evidence yang dihasilkan production evidence CLI (process exact-money-operator-cli) DITOLAK migration CLI karena serial integration lock tidak dimiliki actor/process yang sama — schema tetap 901
- Artifact yang dimarkah exact-money-production-migration-cli pass, tapi artifact semacam itu tidak dapat dihasilkan unmodified evidence CLI
- Ini circular dependency: operator nyata tidak bisa bermigrasi titik

Yang harus dicapai — putuskan desain yang benar secara domain, dokumentasikan:
1. Production migration end-to-end executable dengan packaged CLIs yang tidak dimodifikasi: evidence generation → migration execution, sebagai satu operator owner. Model identitas yang benar kemungkinan: lock ownership terikat pada owner+installation+window, BUKAN process-name literal CLI — karena evidence generation dan migration execution memang dua invocation terpisah dari operator yang sama. Tapi verifikasi dulu intent asli lock — jangan melemahkan single-writer protection demi convenience.
2. Single-writer protection HARUS tetap enforced: dua migration CLI bersamaan tetap ditolak; cross-installation/cross-owner artifact tetap ditolak.
3. Negative tests: repro reviewer round 10 sekarang fail-closed untuk serangan, pass untuk operator legitimate. Positive E2E test: evidence CLI → migration CLI chain EM-6..EM-10 executable end-to-end pada file-backed database.
4. npm run verify hijau penuh. Commit deliverables — thread tanpa commits dianggap gagal.

Catatan: bila desain mengharuskan perubahan evidence CLI/migration CLI usage atau flags, dokumentasikan persis — runbook akan mengikuti implementasimu.
