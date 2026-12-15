Kamu lane audit/browser-qa-r4 untuk repo kasir-sendiri, base origin/main. READ-ONLY terhadap kode produksi; output audit doc. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: re-audit browser surface di HEAD, fokus utama: (1) verifikasi fraud findings workflow baru (feat/fraud-findings-workflow merged — pagination semua findings terjangkau, disposition workflow berfungsi, audit trail tampil), (2) verifikasi accessibility fixes wave terakhir benar berfungsi di browser nyata (live announcements tidak noisy, focus restoration, keyboard piutang table, bypass mechanism), (3) regression scan umum seperti round sebelumnya.

METODE: pola tests/browser-qa/. Setiap temuan wajib evidence (screenshot/selector/nilai terukur).

OUTPUT: docs/reviews/browser-qa-r4-2026-12.md — verdict per area + ranked findings baru bila ada.