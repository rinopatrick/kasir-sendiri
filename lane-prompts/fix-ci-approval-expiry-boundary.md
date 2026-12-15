Kamu lane `fix/ci-approval-expiry-boundary` untuk repo kasir-sendiri, base `origin/main` terbaru. Baca `AGENTS.md`.

KONTEKS: GitHub Actions Windows CI pada `main` gagal di run `49119855375` untuk commit `merge: chore/exact-static-debt` dengan failure:
`tests/identity-approvals.test.ts:1756` — `expireApprovals lazily expires pending and approved approvals exactly at the boundary with audit`, assertion `exactly at expiry time the approval is expired`, actual `2`, expected `1`. Test yang sama pass sekali di Windows lokal, jadi ini tampak flaky/timing-dependent. Hipotesis awal (harus diverifikasi, bukan diasumsikan): `pendingExpiry` dan `approvedExpiry` dapat memiliki millisecond ISO timestamp yang sama karena kedua request dibuat berdekatan; pada expiry timestamp yang sama, sweep memang benar meng-expire dua row sehingga expected `1` invalid. Bisa juga ada defect clock semantics produk — buktikan dulu.

TUGAS: diagnosis dan perbaiki root cause flake CI ini dengan TDD/disiplin regression-test:
1. reproduksi deterministik kondisi timestamp expiry sama atau boundary clock yang memicu actual `2`;
2. bila defect test: perbaiki test agar mengendalikan/membedakan expiry timestamp atau membuat fixture deterministic tanpa melemahkan assertion semantic expiry boundary;
3. bila defect produk: perbaiki `src/identity/approvals.ts` dengan test gagal dulu;
4. pastikan semantic bisnis tetap: expiry berlaku exactly at boundary (`expires_at <= now` tidak valid), consumed tidak expired, expiry idempotent, audit tetap tepat satu per row.

SCOPE FILE: `tests/identity-approvals.test.ts`, `src/identity/approvals.ts` hanya bila produk benar-benar defect, dan helper test langsung terkait. Jangan sentuh exact-money migration internals, workflow CI, atau area identity recovery yang baru saja integrated.

ATURAN: TDD (red-green), `npm run verify` hijau penuh, commit bertahap, jangan melemahkan test/enforcement, jangan tanya owner. Thread tanpa commit dianggap gagal.
