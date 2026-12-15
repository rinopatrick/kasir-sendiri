Kamu lane audit/accessibility-cashier-ui untuk repo kasir-sendiri, base origin/main. READ-ONLY terhadap kode produksi; output audit doc saja. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: audit aksesibilitas WCAG 2.2 AA menyeluruh pada browser surface POS kasir — ini aplikasi produksi yang dipakai owner tiap hari. Fokus: keyboard navigation lengkap (kasir harus bisa operasi tanpa mouse saat ramai), focus management di modal/drawer flows, contrast ratio di semua state, label/nama aksesibel untuk kontrol interaktif, screen-reader announcements untuk perubahan dinamis (total berubah, error, sukses), touch target size di mobile layout, reduced-motion respect.

METODE: gunakan browser QA harness yang ada (tests/browser-qa/) sebagai pola; jalankan server, audit halaman utama kasir + piutang + fraud + admin. Setiap temuan wajib evidence (selector, screenshot path, nilai terukur — bukan opini).

OUTPUT: docs/reviews/accessibility-audit-2026-12.md — ranked findings (critical/high/medium/low) dengan remediation konkret per finding. Klasifikasikan mana yang quick-fix vs structural.