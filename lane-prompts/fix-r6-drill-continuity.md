Tutup R6-06 MEDIUM dan R6-09 MEDIUM dari docs/reviews/adversarial-review-round6-2026-12.md (baca dulu kedua finding itu). Repo: kasir-sendiri, base origin/main ff887f5. Baca AGENTS.md, TDD, verify hijau.

SCOPE:
- tests drill/power-loss/continuity + src drill/continuity evidence modules
- exact-money precondition wiring untuk drill artifacts
- JANGAN sentuh src/payments.ts, src/posting.ts, operational runtime, exact-money migration core logic (selain precondition wiring drill)

PEKERJAAN:
1. R6-06: tambahkan EM-10 file-backed crash/power-loss drill — bukti bahwa destructive retirement migration atomic terhadap kill -9 / power-loss di tengah eksekusi pada database file nyata (bukan in-memory). Pola: mulai migration, kill proses di titik-titik strategis, buka ulang database, buktikan tidak ada partial state (schema utuh pre atau post, tidak ada half-retired). Ikuti pola drill evidence hardening yang sudah ada di repo.
2. R6-09: hubungkan drill artifacts sebagai executable precondition — continuity yang sekarang blocked_gap harus tuntas: drill/pass evidence terhubung cryptographically ke precondition migration sehingga migration destructive benar-benar menolak jalan tanpa drill evidence fresh yang ter-binding (installation + schema + window), bukan attestation naratif. Ikuti pola canonical artifact validation EM-7 pasca round-5/6 yang sudah masuk main.
3. Semua test drill/continuity existing harus tetap hijau.

VERIFIKASI WAJIB: npm run verify hijau 100%. Commit bertahap. Jangan tanya owner. Selesaikan penuh.
