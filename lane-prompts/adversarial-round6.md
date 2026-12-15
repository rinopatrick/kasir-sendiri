Kamu lane adversarial review round 6 untuk repo KasirSendiri — READ-ONLY audit, penutup verifikasi endgame wave.

## Konteks
Round 5 menemukan E1/E2 high di EM-7 (provenance honesty + precondition evidence) — fix-nya sudah merged. Sejak itu wave final masuk main tanpa adversarial review:

1. **EM-10** (`feat/exact-money-em10`) — slice retirement final exact-money: menghapus legacy numeric storage/projections/staging secara dormant-capability. Ini slice paling destruktif di chain.
2. **fix/r5-em7-provenance-evidence** — precondition evidence ketat EM-7 (canonical artifact hashing, execution window, schema binding).
3. **fix/security-posture-gates** — server bind policy + security headers.
4. Drill evidence hardening + migration operator runbook (sudah masuk sebelumnya tapi belum pernah diaudit sebagai kesatuan dengan EM-10).
5. Integration patch test fixtures EM-10 (commit terbaru di main).

## Tugas
Audit adversarial dengan scrutiny penuh terhadap wave di atas, fokus:

1. **Correctness destruktif EM-10**: apakah retirement benar-benar fails-closed? Apakah ada path di mana legacy data bisa hilang tanpa evidence owner/P5 lengkap? Apakah atomicity claim ("removes legacy storage and preserves exact evidence atomically") benar-benar atomic di level SQLite transaction + power-loss?
2. **Provenance chain end-to-end**: EM-6→EM-7→EM-9→EM-10 hash binding — adakah link yang bisa dipalsukan/dilewati? Verifikasi canonical artifact validation tidak punya bypass (misalnya artifacts optional di edge case, cleanup race, hash mismatch tolerance).
3. **Security posture gates**: bind policy + headers — apakah benar menutup attack surface yang dimaksud review round sebelumnya? Ada bypass (IPv6, localhost alias, proxy headers)?
4. **Interaction effects**: apakah kombinasi EM-10 + security gates + drill hardening memperkenalkan celah yang tidak ada di masing-masing isolated?
5. Regression risk untuk operasional toko nyata: apakah ada behavior change yang bisa membuat owner terkunci dari datanya sendiri tanpa jalur recovery?

## Batasan keras
- READ-ONLY: dilarang mengubah src/tests apapun. Satu-satunya file yang kamu tulis: `docs/reviews/adversarial-review-round6-2026-12.md`.
- **File itu harus di-COMMIT ke branch (commit adalah deliverable wajib). Push tetap dilarang.**
- Setiap finding wajib: severity (high/medium/low), evidence konkret (file:line + repro reasoning), dan rekomendasi executable. Bila klaim "aman", harus dibuktikan dengan tracing kode, bukan asumsi.
- Jalankan `npm run verify` sekali untuk konfirmasi baseline hijau sebelum audit.

## Laporan akhir
Ringkas bahasa Indonesia: verdict per area, daftar finding berperingkat, dan keputusan owner yang diperlukan.
