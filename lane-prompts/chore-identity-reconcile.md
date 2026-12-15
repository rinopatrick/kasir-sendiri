Kamu lane chore/identity-branch-reconciliation untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md. Jangan tanya owner.

TUGAS: rekonsiliasi branch identity yang menggantung. Saat ini ada branch unmerged: feat/identity-recovery-complete (+7 commits di depan main) dan feat/identity-recovery-task14 (+5). Sementara feat/identity-recovery-completion (beda lagi) SUDAH merged kemarin. Tidak jelas apakah kedua branch itu (a) superseded oleh yang sudah merged, (b) berisi kerja nyata yang belum masuk, atau (c) duplikat parsial.

LANGKAH:
1. Diff kedua branch vs main dan vs satu sama lain — petakan apa isinya sebenarnya.
2. Untuk kerja yang GENUINE dan belum ada di main: port ke branch lane ini dengan TDD (test gagal dulu bila behavior), npm run verify hijau, commit bertahap.
3. Untuk yang superseded/duplikat: dokumentasikan kenapa, jangan port.
4. OUTPUT: (a) commits hasil port bila ada, (b) docs/reviews/identity-branch-reconciliation-2026-12.md — keputusan per commit/file dengan bukti, supaya branch lama bisa dihapus owner dengan yakin.

SCOPE FILE: src/identity/** + test terkait + docs output. JANGAN sentuh: exact-money, fraud, piutang, UI kasir.