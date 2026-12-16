# KasirSendiri Conveyor Resume Brief — 2026-12-09

> **HISTORICAL SNAPSHOT 2026-12-09 — DO NOT USE FOR CURRENT RESUME.**
>
> Dokumen ini retired sebagai handoff point-in-time. State di bawah — hash `main`, schema, test count, wave kerja, browser signoff, dan versi Node VPS — tidak lagi merepresentasikan HEAD current.
>
> Untuk resume current, jangan mengikuti snapshot ini. Gunakan sumber berikut lalu verifikasi ulang terhadap `git status`, `git log`, dan `package.json` pada checkout aktual:
>
> - `docs/ops/exact-money-production-migration-runbook.md` untuk frozen implementation baseline dan production migration gate;
> - `docs/ops/owner-execution-playbook.md` untuk urutan operasional owner current;
> - `docs/reviews/README.md` untuk lifecycle adversarial review current;
> - `conveyor-status.md` untuk living conveyor log bila conveyor masih dipakai.
>
> Konten setelah banner ini dipertahankan hanya sebagai evidence historis. Jangan menjalankan instruksi VPS/Node/wave di bawah tanpa revalidasi eksplisit terhadap HEAD.

Dokumen historis ini awalnya memungkinkan SESI APAPUN (laptop baru, VPS, agent baru) melanjutkan conveyor tanpa konteks sesi sebelumnya. Ditulis sebelum owner pergi 20 jam.

## State terkini

- **main**: `b175aae`+ (selalu `git fetch` + cek `git log`)
- **Schema**: v19+ | **Tests**: 1444/1444 hijau | **Verifikasi**: `npm run verify` (`npm ci` dulu di clone baru)
- **Browser-quality**: SIGNOFF (docs/reviews/browser-qa-reaudit-r2-2026-12.md)
- Repo canonical: GitHub `rinopatrick/kasir-sendiri`. Semua decisions di `docs/decisions/` authoritative.

## Lane in-flight saat laptop mati (WIP branches SUDAH di-push ke GitHub)

| Branch | Tugas | Status |
|---|---|---|
| ~~`fix/r4-backup-protected-path`~~ | SUDAH TERINTEGRASI ke main sebelum owner pergi | selesai |
| ~~`fix/r4-scale-harness`~~ | S1/S2/S3: scale harness mengukur hal yang benar | SUDAH TERINTEGRASI — operational write path, protected v2 backup verify/drill, semantic dataset digest |
| ~~`feat/exact-money-em6`~~ | SUDAH TERINTEGRASI ke main (capability dormant, tanpa migration) | selesai |
| ~~`feat/exact-money-em7`~~ | SUDAH TERINTEGRASI ke main (rebuild capability dormant, non-final v902) | selesai |

UPDATE 2026-12-09: backup protected path + EM-6 + R4 scale harness + EM-7 + attachment backup integration merged. Tidak ada lane WIP tersisa. Full-scale evidence: 10k items/500 customers/100k sales, dataset hash `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254`, protected v2 backup 8.868s + verify 1.051s + drill 14.273s all pass; operational write rehearsal covers drawer, exact cash/mixed-credit sale, idempotent replay/conflict, receivable payment, 4 concurrent transfers, approval-backed opname posting. Wave berikutnya: adversarial round 5; EM-8/9/10 tetap serial eksklusif setelahnya.

**Resume procedure per lane**: evaluasi branch tip vs intent, lanjutkan atau redispatch. JANGAN merge tanpa `npm run verify` hijau + cek tidak ada untracked/dirty deliverable (lesson pola lupa-commit).

## Integrasi SOP

1. Cek branch bersih. 2. `git merge --no-ff` serial. 3. Konflik = UNION semantik — baca konsumen sebelum memilih sisi; jangan weaken tests. 4. `npm run verify` hijau. 5. Push. 6. Refill slot. Migration lanes pakai numbering non-final (v90x), integrator renumber ke final. Destructive slices integrasi eksklusif.

## Antrian wave (terdefinisi)

1. **Adversarial round 5** setelah fix wave r4 masuk
2. **EM-8/9/10** serial, integrasi eksklusif
3. Drill evidence final: restore drill + power-loss rehearsal

## Lane dispatch template (t3)

`--provider pi --model devin/swe-2.1 --option thinking=max --worktree <base> --branch <br>`. Project-id bukan path. Prompt wajib: branch, jangan push/merge/PR, TDD red-green, file harus di-COMMIT (git status bersih), hard constraints domain, npm run verify + laporan exact.

## Owner decisions final (jangan re-ask)

0016 IDR display, 0017 exact-money D1-D8, 0019 backup/restore 13 items — di `docs/decisions/`. Nol gate implementasi tersisa. Production migration butuh owner-triggered maintenance window (D7) — belum dijadwalkan.

## VPS continuation

Linux + Node 22+ (node:sqlite) + git + pi + t3 + credentials devin/swe-2.1 + deploy key repo. Orkestrasi via pi session di tmux/systemd. SECURITY: repo berisi IP toko — VPS hardened (SSH key-only, ufw, fail2ban, non-root), secrets env-only. Brief ini + docs/ cukup untuk agent baru melanjutkan tanpa sesi lama.
