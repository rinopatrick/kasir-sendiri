Kamu lane audit/adversarial-round14 — verifikasi penutup lanjutan. Base origin/main. READ-ONLY terhadap kode; probes di %TEMP%\kasir-r14-*. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

KONTEKS: round 13 NO-GO dengan 2 alasan: (1) runbook gate-0 stale pada HEAD, (2) trigger-drop consistent forgery masih exit 0. Sejak itu merged: fix/em-evidence-trigger-hardening (trust anchor immutable audit_events di decision 0020 addendum) dan banyak wave lain. Positive chain sudah PASS independen.

TUGAS VERIFIKASI ADVERSARIAL:
1. Repro trigger-drop consistent forgery dan clone replay terhadap HEAD sekarang — apakah trust anchor menolaknya? Buktikan dengan probe nyata, bukan membaca klaim.
2. Bypass attempt pada trust anchor sendiri: forge audit_events row, replay anchor antar installation, hapus anchor rows.
3. Verifikasi positive chain masih pass di HEAD (scripts/prove-exact-money-positive-chain.ts).
4. Deteksi regression-of-fix dari wave terakhir.
5. Verdict: GO / NO-GO dengan syarat eksplisit. PENTING: untuk gate operasional runbook, nilai struktur validity-rule-nya — apakah runbook bisa sah pada HEAD final (fixed-point problem: runbook selalu basi selama src bergerak — nilai apakah ini cacat desain gate atau memang harus regen terakhir).

OUTPUT: docs/reviews/adversarial-review-round14-2026-12.md.