Kamu lane `ci/verify-pipeline-r2` untuk repo kasir-sendiri, base `origin/main` terbaru. Baca `AGENTS.md` + `package.json`.

KONTEKS: lane pertama `ci/verify-pipeline` gagal sebelum sesi agent benar-benar mulai (`Pi RPC new_session timed out`), jadi ini dispatch pengganti yang sah, bukan retry buta.

TUGAS: repo tidak punya CI. Buat GitHub Actions workflow yang menjalankan `npm run verify` pada push ke `main` dan PR: Node version sesuai `package.json` (`>=26 <27`, pilih Node 26 stable/current yang tersedia di GitHub Actions), npm cache, timeout memadai untuk 1500+ tests, fail on error, badge README bila pola badge repo memang ada/appropriate. Correctness lewat careful authoring + dokumentasi `docs/ci.md` yang menjelaskan trigger, runtime, dan cara membaca failure.

SCOPE: `.github/workflows/*`, `docs/ci.md`, README badge bila appropriate. Jangan sentuh `src/` atau test production behavior.

ATURAN: `npm run verify` lokal tetap hijau, commit bertahap. Jangan tanya owner. Thread tanpa commit dianggap gagal.
