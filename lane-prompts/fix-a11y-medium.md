Kamu lane fix/accessibility-medium-low untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: tutup sisa findings medium+low dari docs/reviews/accessibility-audit-2026-12.md (critical+high sudah merged di wave sebelumnya — baca dokumen untuk detail remediation):
- A11Y-06 Medium: loop keyboard kasir tidak kembali ke scan setelah add/sale
- A11Y-07 Medium: document title statis untuk semua hash route
- A11Y-08 Medium: nav mobile dipaksa horizontal-scroll alih-alih wrap
- A11Y-09 Medium: aria-label pada generic div tanpa role
- A11Y-10 Low: error scan tidak terasosiasi programatik dengan input invalid
- A11Y-11 Low: checkbox admin/piutang hanya 19px clickable height

SCOPE FILE: UI/browser surface + css + test terkait. JANGAN sentuh: exact-money, fraud logic, piutang business logic, server routes, backup.