Tutup temuan security transport/bind dari adversarial round 6: R6-07 MEDIUM (wildcard bind policy dapat dilewati IPv6 wildcard non-canonical, tidak ada explicit overlay IP proof) dan R6-08 MEDIUM (TLS/reverse-proxy/cookie Secure contract belum ditutup, binary responses belum memakai baseline security header terpusat). Baca docs/reviews/adversarial-review-round6-2026-12.md dulu. Repo: kasir-sendiri, base origin/main 706189c. Baca AGENTS.md, TDD.

SCOPE KEPEMILIKAN FILE:
- src/server/* bind policy, security headers, transport/cookie handling
- tests/server-bind-policy.test.ts, tests/server-security-headers.test.ts, test baru terkait
- JANGAN sentuh exact-money migration files atau operational posting logic.

PEKERJAAN:
1. R6-07: implementasi semantic IP parser untuk bind policy — semua representasi wildcard (IPv4 0.0.0.0, IPv6 canonical ::, dan non-canonical seperti 0::0, ::0, expanded forms) harus terdeteksi setara dan ditolak sesuai policy. Tambahkan explicit overlay/interface allowlist contract: bind ke non-loopback hanya boleh bila interface/IP ada di allowlist eksplisit konfigurasi. Test semua variasi representasi.
2. R6-08: tutup transport contract — implementasikan satu jalur terpusat sehingga SEMUA response termasuk binary memakai baseline security headers. Definisikan dan test cookie Secure attribute contract di balik reverse proxy (X-Forwarded-Proto handling atau dokumentasi eksplisit bila TLS termination di proxy). Bila native TLS di luar scope codebase, kunci kontraknya lewat test + konfigurasi yang fails-closed.
3. Semua test security existing harus tetap hijau; tambahkan coverage untuk celah yang ditemukan review.

VERIFIKASI WAJIB: npm run verify hijau 100%. Commit bertahap. Jangan tanya owner — implementasikan hardening fails-closed; keputusan deployment akhir tetap milik owner nanti. Selesaikan penuh.
