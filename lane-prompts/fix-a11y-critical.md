Kamu lane fix/accessibility-critical-high untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: tutup 5 findings critical+high dari docs/reviews/accessibility-audit-2026-12.md (baca detail+remediation di dokumen itu):
- A11Y-01 Critical: perubahan total/cart/payment kasir tidak diumumkan screen-reader — tambah live region announcements yang tepat (tidak noisy) untuk scan berhasil, total berubah, payment kurang/cukup.
- A11Y-02 Critical: tabel piutang mobile scrollable tidak keyboard-accessible.
- A11Y-03 High: focus jatuh ke body setelah drawer/relock flow — kembalikan ke trigger atau posisi logis.
- A11Y-04 High: tidak ada bypass mechanism untuk 18 link nav berulang (skip-link atau landmark structure).
- A11Y-05 High: boundary input/select utama di bawah 3:1 contrast.

SCOPE FILE: UI/browser surface files + css tokens + test terkait. JANGAN sentuh: exact-money, fraud logic, piutang business logic, server routes.

REQUIREMENT: verification harus termasuk evidence terukur seperti audit (computed contrast values, keyboard walkthrough). Bila ada pattern test browser-qa yang bisa menangkap regression, tambahkan.