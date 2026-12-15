Kamu lane fix/r11-replay-single-use-r3 untuk repo kasir-sendiri, base origin/main 0102aad. Baca AGENTS.md, TDD (test gagal dulu), npm run verify hijau, commit bertahap. Jangan tanya owner.

TUGAS: tutup R11-04 MEDIUM — artifact evidence exact-money harus single-use terhadap clone installation. Lihat docs/reviews/adversarial-review-round11-2026-12.md section R11-04 dan docs/reviews/adversarial-review-round12-2026-12.md untuk konteks trust-anchor (96a9c52) yang sudah ada.

SCOPE FILE: src/db/exact-money-em6/7/8/9/10 evidence validation modules + test terkait. JANGAN sentuh: fraud files, receivables/piutang files, UI, docs/reviews.

REQUIREMENT: artifact yang sudah dipakai untuk migration di installation A tidak boleh valid ulang di clone installation B walau bytes identik — binding ke installation identity + consumption marker. Negative probe: replay-clone harus ditolak fail-closed. Positive: chain normal tetap pass (tests/exact-money-positive-chain-probe.test.ts harus hijau).

CATATAN: branch fix/r11-replay-single-use-r2 punya +1 commit partial (lane cancelled) — boleh dibaca untuk referensi di worktree lama tapi kerjakan fresh dari origin/main.