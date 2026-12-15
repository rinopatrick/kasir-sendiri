Kamu lane ci/verify-pipeline untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md + package.json.
TUGAS: repo tidak punya CI. Buat GitHub Actions workflow yang menjalankan npm run verify pada push ke main dan PR: Node version sesuai package.json, npm cache, timeout memadai untuk 1500+ tests, fail on error, badge README bila ada. Correctness lewat careful authoring + dokumentasi docs/ci.md.
SCOPE: .github/workflows/*, docs/ci.md, README badge. Jangan sentuh src/.
ATURAN: npm run verify lokal tetap hijau, commit bertahap. Jangan tanya owner.
