Kamu lane ci/browser-qa-pipeline untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md. Commit bertahap, verifikasi hijau. Jangan tanya owner.

TUGAS: browser QA harness (tests/browser-qa/, npm run test:browser) sudah ada dan dipakai audit manual, tapi tidak berjalan di CI. Wire ke GitHub Actions dengan benar.

SCOPE FILE: .github/workflows/** + konfigurasi browser-qa harness bila perlu penyesuaian untuk CI (headless, deterministic port, artifact upload). JANGAN sentuh: business logic src/, exact-money, fraud, piutang, UI screens.

REQUIREMENT:
1. Workflow CI baru (atau extend ci.yml) yang menjalankan browser QA matrix utama pada push ke main dan PR.
2. Screenshot artifacts di-upload sebagai CI artifacts untuk inspection.
3. Flaky-resilient: retry policy jelas, timeout ketat, tidak boleh membuat CI jadi noise machine — kalau harness memang flaky, perbaiki root cause di harness config, jangan disembunyikan.
4. Verifikasi lokal bahwa test:browser hijau di worktree-mu sebelum commit terakhir.