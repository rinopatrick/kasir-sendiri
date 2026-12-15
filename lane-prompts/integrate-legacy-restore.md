Kamu lane chore/integrate-legacy-restore untuk repo kasir-sendiri. Baca AGENTS.md.

TUGAS: branch fix/backup-legacy-restore-path berisi 9 commits feature authenticated legacy forward-restore (TDD lengkap) yang belum pernah terintegrasi. Branch itu ditulis sebelum perubahan besar drill-evidence continuity di main (lane fix-r6-drill-continuity menjadikan drill artifacts executable preconditions). Integrasikan dengan benar:

1. Buat worktree/branch integrasi dari origin/main current, merge fix/backup-legacy-restore-path.
2. Resolusi konflik — perhatian khusus pada tests/drill/evidence/current/* dan scripts/drill/run-drills.ts: evidence drills harus konsisten dengan invariant continuity current di main. Bila ragu, regenerasi evidence lewat harness drill resmi, jangan edit JSON manual.
3. npm run verify harus hijau PENUH di branch integrasi.
4. Bila ternyata branch ini sudah superseded (fitur legacy-restore sudah ada di main dengan bentuk lain), jangan dipaksakan — dokumentasikan saja di commit message/ringkasan akhir.
5. Push branch integrasi kamu sendiri (integrate/legacy-restore) — JANGAN push ke main. Commit bertahap.