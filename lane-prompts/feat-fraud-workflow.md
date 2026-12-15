Kamu lane feat/fraud-findings-workflow untuk repo kasir-sendiri, base origin/main 0102aad. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: tutup finding browser-qa-r3 (docs/reviews/browser-qa-r3-2026-12.md): setelah >100 findings, immutable findings lama tidak dapat dijangkau dari browser surface, dan tidak ada workflow disposition/review — critical finding lama bisa tersembunyi.

SCOPE FILE: src/antifraud/**, src/server/ fraud routes, UI fraud screens + test terkait. JANGAN sentuh: exact-money (src/db/exact-money-*), receivables/piutang, docs/reviews.

REQUIREMENT:
1. Pagination/keyset pada findings list sehingga SEMUA findings dapat dijangkau (bukan cuma 100 terbaru).
2. Workflow review/disposition minimal: reviewer dapat menandai finding (reviewed/false-positive/escalated) dengan audit trail, dan filter unread/unreviewed.
3. Browser-verifiable: tambah test pada browser QA harness bila ada pattern-nya.