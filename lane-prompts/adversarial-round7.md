Kamu adversarial reviewer round 7 — penutup verifikasi untuk seluruh fix wave round-6. Lane read-only: output tunggal docs/reviews/adversarial-review-round7-2026-12.md. Jangan modifikasi kode. Repo: kasir-sendiri, base origin/main terbaru. Baca AGENTS.md.

KONTEKS: round 6 (docs/reviews/adversarial-review-round6-2026-12.md) memberi NO-GO dengan 5 HIGH (R6-01..R6-05) + 5 MEDIUM (R6-06..R6-10). Semua sudah ditangani wave fix yang sekarang di main. Tugasmu BUKAN review umum baru — tapi verifikasi adversarial bahwa setiap finding round-6 benar-benar CLOSED, plus mendeteksi regression/celah baru yang diperkenalkan fix-nya sendiri.

PEKERJAAN:
1. Untuk setiap R6-01..R6-10: baca ulang finding aslinya, lalu buktikan dengan evidence konkret (file:line, test yang dieksekusi, trace eksekusi) apakah CLOSED, PARTIAL, atau masih OPEN. Jalankan test yang relevan bila perlu. Standar: CLOSED hanya bila celah asli tidak lagi reproducible DAN tidak dipindahkan ke tempat lain.
2. Khusus R6-01: eksekusi chain EM-6..EM-10 end-to-end pada satu database file dan buktikan coherent — jangan percaya klaim, jalankan.
3. Khusus R6-02: verifikasi post-retirement smoke operasional benar-benar meng-cover drawer open/close, sale posting, payment allocation, catalog/stock read.
4. Khusus fix drawer cash (commit ff887f5): periksa apakah tri-state logic legacy/dual/retired ada celah baru — misalnya path mana yang bisa skip cross-check secara tidak sah.
5. Adversarial terhadap fix itu sendiri: canonical artifact validation baru (R6-04) — coba bypass dengan artifact valid tapi stale/wrong-window/wrong-installation. TOCTOU fix (R6-05) — apakah write-exclusion benar-benar covers validation+rebuild atomic.
6. Verdict akhir per finding + overall: GO/NO-GO untuk production migration window, dengan sisa blocker eksplisit bila ada.

Commit dokumennya. Standar evidence seperti round sebelumnya: klaim harus reproducible.
