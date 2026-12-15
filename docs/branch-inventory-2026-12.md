# Branch Inventory — Stale Branch Reconciliation 2026-12

- **Lane:** `x/stale-branch-recon`
- **Base evidence:** `origin/main` `e44ca7e96516248c11054768160635b1bd5a615a` (`e44ca7e`, `merge: x/validate-owner-drills`)
- **Tanggal evidence:** 2026-12-14–15 WIB
- **Scope:** enam branch menggantung yang diminta owner: `feat/identity-recovery-complete`, `feat/identity-recovery-task14`, `docs/operations-readiness-final`, `fix/r4-scale-harness`, `docs/adversarial-review-round6`, `audit/adversarial-round14`
- **Constraint lane:** read-only terhadap production `src/`; tidak ada branch yang dihapus; hanya konten docs-only yang terbukti bernilai dan zero-risk yang di-port.
- **Catatan base:** `origin/main` bergerak dua kali selama review. Round14 conflict resolution awal divalidasi pada `200af52`; sebelum finalisasi lane di-merge dengan base baru `e44ca7e` melalui `7a100a2`. Seluruh count/status final di dokumen ini memakai `e44ca7e`. File trust-anchor/backup-key substrate tidak berubah antara dua base tersebut.

## 1. Verdict ringkas

| Branch | Tip dan behind/ahead vs `origin/main` | Isi unik | Verdict nilai | Action di lane ini | Rekomendasi branch |
|---|---:|---|---|---|---|
| `feat/identity-recovery-complete` | local=remote `9a7ba9cba335466f864396c86f5075a66b9e2be6`; `638/7` | 7 commit recovery hardening/docs | **fully superseded**; patch-id dan blob final sama dengan `main` | tidak di-port | **delete safe** local+remote setelah owner review |
| `feat/identity-recovery-task14` | local=remote `32fb2fa54c2c86d602440797b161f707daae8704`; `654/5` | 5 commit recovery awal | 4 superseded; 1 automatic device enrollment **rejected by merged spec** | tidak di-port | **delete safe** local+remote setelah owner membaca caveat enrollment |
| `docs/operations-readiness-final` | local=remote `dffff5b1343a0892ba4f225cb93b5e12c46ae8f1`; `657/3` | 3 commit readiness backup/restore | **fully superseded** oleh integrasi+alignment di `main` | tidak di-port | **delete safe** local+remote setelah owner review |
| `fix/r4-scale-harness` | local `293a6ad4a9b1ca3f49898b17c43dc9432537a88c`; `280/1`. Remote berbeda: `origin/fix/r4-scale-harness` `d4dccda90da52646271e8181563d319e493a6632`; `271/0` | 1 commit lokal gabungan harness scale; menyentuh scripts+tests+README | scope utama **superseded semantically** oleh dua commit split yang sudah merged; commit bukan docs-only sehingga tidak eligible | tidak di-port | remote branch **delete safe** karena merged; local branch **archive, jangan delete otomatis** sampai owner memutuskan residual concurrency/docs ideas |
| `docs/adversarial-review-round6` | local-only `edd90ad85996788e9c5243248ff9a0a19e47f575`; `230/1` | 1 commit docs-only koreksi verification baseline + finding R6-11 | **valuable, zero-risk docs-only** | cherry-picked sebagai `52ef38a` | delete local setelah lane ini merged/owner review |
| `audit/adversarial-round14` | local-only `96f463d2de1c414623c63f5d9d15fdc2a2377c4a`; `45/1` | 1 commit docs-only critical key-substitution audit | **valuable, zero-risk docs-only**, tetapi add/add conflict dengan round14 lain di `main` | merged sebagai `99c7b5f` dengan companion-file resolution | delete local setelah lane ini merged/owner review |

Format count adalah `main-only/branch-only` (equivalent `behind/ahead`) dari:

```bash
git rev-list --left-right --count origin/main...<branch>
```

## 2. Metode evidence

Command/repro utama:

```bash
git fetch origin --prune
git merge --ff-only origin/main
git rev-list --left-right --count origin/main...<branch>
git log --oneline --reverse origin/main..<branch>
git diff --name-status origin/main...<branch>
git rev-parse <ref>:<file>
git show --format= --no-ext-diff <commit> | git patch-id --stable
git merge-base --is-ancestor <commit> origin/main
```

Interpretasi:

- three-dot diff dipakai untuk melihat perubahan sejak merge-base, bukan seluruh drift `main`.
- stable patch-id dipakai untuk membuktikan duplicate exact setelah cherry-pick/rebase.
- blob hash akhir dipakai untuk membuktikan apakah net effect file sudah ada di `main`.
- untuk branch docs paralel yang sama-sama menambah path yang sama, penilaian dilakukan pada isi temuan, lifecycle, dan apakah finding masih current di base final.

Dua laporan reconciliation sebelumnya adalah controlling evidence dan tidak diulang mentah di sini:

- `docs/reviews/identity-branch-reconciliation-2026-12.md`
- `docs/reviews/ops-readiness-reconciliation-2026-12.md`

## 3. `feat/identity-recovery-complete` — superseded, tidak ada port

### Isi

Tujuh commit branch-only:

```text
0ff6a6b fix: block exact unicode password copies in audit
bc6a86b fix: detect trimmed password bodies in recovery text
c038a23 fix: fail closed on empty owner location scopes
84b6033 fix: record observed recovery hostnames in audit
87fac6b docs: clarify recovery seeding and migration residuals
d755c75 fix: audit recovery-triggered identity seed effects
9a7ba9c docs: clarify sqlite forensic preimage copies
```

Files sejak merge-base:

```text
M docs/runbooks/identity-recovery.md
M scripts/recover-owner.ts
M tests/identity-recovery.test.ts
```

### Status terhadap `main`

`docs/reviews/identity-branch-reconciliation-2026-12.md` sudah membuktikan:

- ketujuh commit punya stable patch-id exact sama dengan counterpart di `feat/identity-recovery-completion`, yang sudah merged;
- blob akhir ketiga file bit-identical dengan `origin/main`;
- tidak ada file lain yang perlu direview.

Kesimpulan: **fully superseded**. Tidak ada behavior, test, atau docs yang hilang bila branch dihapus.

### Action dan rekomendasi

- Action lane ini: **tidak di-port**.
- Rekomendasi: **safe to delete** local+remote setelah owner/maintainer membaca laporan identity reconciliation.
- Hash tip untuk audit trail: `9a7ba9cba335466f864396c86f5075a66b9e2be6`.

## 4. `feat/identity-recovery-task14` — tidak ada port; satu unique commit rejected-by-spec

### Isi

Lima commit branch-only:

```text
e41b966 fix: harden recovery forensic audit boundaries
83fcd38 fix: canonicalize recovery usernames for login
22bd4dd fix: fail closed on ineffective owner recovery
6ad83d2 feat: add atomic recovery device enrollment
32fb2fa fix: block password copies in recovery history
```

Files sejak merge-base sama dengan branch complete: runbook, `scripts/recover-owner.ts`, dan `tests/identity-recovery.test.ts`.

### Status terhadap `main`

Evidence di laporan identity reconciliation:

- `e41b966` exact-patch duplicate dari `9dd2fa7`.
- `83fcd38`, `22bd4dd`, dan `32fb2fa` semantic-superseded oleh implementasi yang sudah merged dan kemudian diperkeras.
- `6ad83d2` memang absent dari `main`, tetapi bukan missing work yang boleh di-port. Runbook current secara eksplisit menyatakan recovery tidak membuat device enrollment/session otomatis; enrollment otomatis memerlukan owner decision dan spec baru.

Dengan demikian tidak ada commit yang eligible. Mengambil file versi `task14` juga akan meregresikan hardening recovery yang lebih baru di `main`.

### Action dan rekomendasi

- Action lane ini: **tidak di-port**.
- Rekomendasi: **safe to delete** local+remote setelah owner membaca caveat `6ad83d2` di section 5.5 laporan identity reconciliation.
- Hash tip untuk audit trail: `32fb2fa54c2c86d602440797b161f707daae8704`.
- Bila automatic/first-trusted-device enrollment suatu hari diinginkan, itu harus menjadi spec baru; jangan bangun dari patch lama ini diam-diam.

## 5. `docs/operations-readiness-final` — superseded, tidak ada port

### Isi

Tiga commit branch-only:

```text
25a16cb docs: add backup restore readiness decision draft
c6fda39 docs: harden backup restore continuity readiness
dffff5b docs: close backup restore readiness review gaps
```

Satu-satunya file sejak merge-base: `docs/design/backup-restore-operational-readiness.md`.

### Status terhadap `main`

`docs/reviews/ops-readiness-reconciliation-2026-12.md` membuktikan:

- branch adalah lineage reviewed-final paralel, lalu substance-nya diintegrasikan ke `main` oleh `e3bc806 docs: integrate backup restore readiness package`;
- blob branch final vs hasil integrasi berbeda hanya satu baris canonical/authority yang memang harus berubah setelah integrasi;
- `e1c4150 docs: align backup capability status` kemudian mem-forward-update lima baris status sesuai implementation yang lebih baru;
- file current di `main` exact sama dengan hasil `e1c4150`.

Lima delta branch-vs-main adalah stale canonical/status lines, bukan konten yang hilang. Port akan mengembalikan klaim lama bahwa backup/restore masih `reserved-future`, padahal implementation current sudah lebih maju.

### Action dan rekomendasi

- Action lane ini: **tidak di-port**.
- Rekomendasi: **safe to delete** local+remote setelah owner/maintainer membaca laporan ops readiness reconciliation.
- Hash tip untuk audit trail: `dffff5b1343a0892ba4f225cb93b5e12c46ae8f1`.

## 6. `fix/r4-scale-harness` — remote merged; local alternate mixed-code branch tidak eligible

### Ref state penting

Branch ini punya divergence local/remote yang harus tidak disamakan:

| Ref | Tip | Status |
|---|---|---|
| `fix/r4-scale-harness` local | `293a6ad4a9b1ca3f49898b17c43dc9432537a88c` | 1 commit unmerged, mixed scripts/tests/README |
| `origin/fix/r4-scale-harness` | `d4dccda90da52646271e8181563d319e493a6632` | **0 commit ahead**; ancestor of `origin/main` |

`git merge-base --is-ancestor origin/fix/r4-scale-harness origin/main` exit `0`.

### Isi commit local unik `293a6ad`

Subject: `fix: make scale rehearsal evidence operational and honest`.

Files:

```text
M scripts/scale/README.md
M scripts/scale/rehearse-production-scale.ts
M scripts/scale/run-rehearsal.ts
M scripts/scale/seed-production-scale.ts
M tests/scale/production-scale-rehearsal-harness.test.ts
M tests/scale/production-scale-rehearsal.test.ts
M tests/scale/production-scale-seed.test.ts
```

Commit ini bukan docs-only. Ia mengubah harness implementation dan tests, jadi berada di luar kategori yang boleh di-port lane ini.

### Status terhadap `main`

Scope commit local — canonical dataset hashing, protected backup verification, operational write/concurrency rehearsal — sudah masuk ke lineage `main` sebagai dua commit split:

- `8260cba fix: measure protected backups and semantic dataset digests in scale harness` (patch-id `2ba0afd5fc403206dc70c39676c9e5d014a0e2ea`)
- `d4dccda fix: measure operational writes in production scale rehearsal` (patch-id `e5751613052ec9e0d9e1c7835439d20941f3f6d2`)

Patch-id commit local gabungan adalah `2e50f721639cc850d8eb35cb59205cd35919b9c1`, jadi bukan duplicate exact. Namun final-state comparison menunjukkan implementasi `main` adalah versi split/revisi yang lebih baru, bukan sekadar commit sama dengan hash berbeda.

Evidence current `main`:

- report memiliki `writeOperations` (`scripts/scale/rehearse-production-scale.ts:70`);
- test mengharuskan protected backup `formatVersion=2`, verification `pass`, restore drill measured dan `pass` (`tests/scale/production-scale-rehearsal-harness.test.ts`);
- write rehearsals current mencakup `drawer-open-exact`, `sale-exact-cash`, `sale-exact-mixed-credit`, `sale-idempotent-replay`, `sale-idempotency-conflict`, `receivable-payment-exact-backoffice`, `transfer-concurrent-batch`, `opname-approval-backed-posting`, dan `drawer-close-exact` (`scripts/scale/rehearse-production-scale.ts:444-675`).

Sebaliknya commit local masih memakai model lama:

- opsi `writeOperations`/`writeConcurrency` configurable;
- write measurement bernama `sale-exact-concurrent`, `sale-credit-exact-concurrent`, `transfer-exact-concurrent`, dsb.;
- backup drill masih dilaporkan sebagai `protected-restore-drill-unavailable-in-main`.

README local memang lebih rinci daripada README current, tetapi tidak zero-risk untuk disalin: sebagian factual sudah stale terhadap implementation current, terutama availability restore drill, model write measurement, dan env configurability. Cherry-pick/commit implementation apa adanya berpotensi regression dan melanggar batas docs-only.

### Nilai residual dan rekomendasi

- Scope implementation utama: **superseded semantically** oleh split implementation di `main`.
- Nilai residual yang mungkin masih menarik: ide dokumentasi canonical `datasetHash` dan ide configurable concurrency measurement. Keduanya tidak dalam bentuk yang akurat/executable untuk langsung di-port.
- Action lane ini: **tidak di-port**.
- Rekomendasi remote: `origin/fix/r4-scale-harness` **safe to delete** karena tip remote sudah ancestor `origin/main`.
- Rekomendasi local: **archive, jangan delete otomatis**. Archive berarti membuat ref permanen/bundle/patch terlebih dahulu, misalnya tag `archive/r4-scale-harness-293a6ad`, atau minimal menyimpan hash `293a6ad4a9b1ca3f49898b17c43dc9432537a88c` di decision log owner. Pertahankan sampai owner memutuskan apakah configurable concurrency/README rewrite layak lane baru. Bila owner menilai ide itu tidak perlu, deletion aman karena implementation scope utama sudah superseded.

## 7. `docs/adversarial-review-round6` — valuable docs-only, cherry-picked

### Isi

Satu commit local-only:

```text
edd90ad docs: update adversarial review verification baseline
```

Patch hanya menyentuh `docs/reviews/adversarial-review-round6-2026-12.md`:

- mengoreksi baseline verification dari “verify tidak bisa dijalankan karena `node_modules` absent” menjadi install sukses + dua run verification;
- mencatat run pertama performance-smoke flake dan run kedua hijau;
- menambahkan finding R6-11 tentang wall-clock performance gate yang flaky pada sample kecil.

### Status terhadap `main`

Sebelum port, blob file di `origin/main` exact sama dengan blob file pada parent commit branch (`04a275e23ef77368c72731b5530a74d4fb963217`), sehingga patch adalah satu-satunya delta dan cherry-pick bersih.

Nilai masih relevan:

- tanpa patch, dokumen round6 di `main` memuat klaim baseline yang salah/tidak final;
- finding R6-11 masih memetakan ke bentuk test current: `tests/accounting-performance.test.ts` masih memakai lima iterasi dan p95 bound `250ms`, sehingga evidence reliability itu tidak boleh hilang hanya karena round6 sebagai gate sudah superseded oleh round7+.

### Action dan rekomendasi

- Action lane ini: **cherry-picked** sebagai commit `52ef38a` (`docs: update adversarial review verification baseline`).
- Rekomendasi: delete local branch setelah lane `x/stale-branch-recon` merged/owner review. Jangan delete sebelum integration lane aman; lane ini sendiri tidak menghapus branch apa pun.

## 8. `audit/adversarial-round14` — valuable docs-only, merged dengan conflict resolution eksplisit

### Isi

Satu commit local-only:

```text
96f463d docs: adversarial review round 14 — NO-GO, key-substitution bypass of evidence trust anchor
```

Patch menambahkan `docs/reviews/adversarial-review-round14-2026-12.md`.

### Konflik paralel round14

`main` sudah memuat dokumen round14 lain dari `x/adversarial-round14` / merge `69d8069`. Dokumen itu memverifikasi closure dua serangan round13 tetapi **tidak memuat** temuan critical F1 key-substitution. Karena kedua lineage sama-sama menambah path yang sama, merge branch ini menghasilkan add/add conflict.

Ini bukan duplicate murni:

- `x/adversarial-round14` blob dan `origin/main` blob untuk path round14 adalah `99d6c9019577886966d175e3922d396e2c1edf38`;
- blob versi `audit/adversarial-round14` adalah `b94a542d8ea97f2f894850a7c27f6faffb10d9cb`;
- diff audit vs main `95/187`, artinya dokumen berbeda substantif, bukan sekadar hash commit berbeda.

### Status finding pada base final `e44ca7e`

| Finding di audit original | Status sekarang | Evidence |
|---|---|---|
| F1 key-substitution trust-anchor bypass | **masih current / belum fixed** | `src/db/exact-money-trust-anchor.ts:95-100` masih lookup `backup_key_epochs` berdasarkan kolom `public_key_fingerprint` lalu memverifikasi signature terhadap `public_key_pem` row yang sama tanpa recompute fingerprint dari PEM |
| F2 positive-chain schema drift | **superseded/fixed** | `1cfbccb fix: align positive-chain proof with base schema`, merged melalui `030cb7b`; proof sekarang derive `SCHEMA_VERSION` |
| F3 trigger-drop consistent forgery closed | overlap dengan closure report | tetap evidence positif, bukan blocker |
| F4 clone replay closed | overlap dengan closure report | tetap evidence positif, bukan blocker |
| F5 runbook gate-0 stale | **masih open** | `docs/ops/exact-money-production-migration-runbook.md` masih pinned `0102aad` dan matrix `em6=23` |

Karena F1 adalah critical security finding yang masih terlihat di source final, dokumen ini bernilai meskipun sebagian finding lain sudah historical.

### Action dan rekomendasi

- Action lane ini: **merged** sebagai merge commit `99c7b5f` (`merge: preserve round14 key-substitution audit`).
- Conflict resolution docs-only:
  - `docs/reviews/adversarial-review-round14-2026-12.md` tetap menjadi closure-verification report, dengan banner lifecycle yang menunjuk companion critical audit dan menandai positive-chain drift sebagai historical;
  - isi report audit original dipreservasi sebagai `docs/reviews/adversarial-review-round14-key-substitution-2026-12.md`, dengan banner yang memisahkan F1 current dari F2 fixed;
  - `docs/reviews/README.md` diperbarui supaya round13 tidak lagi salah berstatus current dan kedua dokumen round14 punya lifecycle yang benar.
- Rekomendasi: delete local branch setelah lane `x/stale-branch-recon` merged/owner review. Jangan delete sekarang; lane ini tidak menghapus branch apa pun.

## 9. Integration ledger lane ini

| Action | Commit | Alasan |
|---|---|---|
| Cherry-pick `docs/adversarial-review-round6` | `52ef38a` | satu commit docs-only, clean apply, memperbaiki evidence verification dan mempertahankan R6-11 |
| Merge `audit/adversarial-round14` | `99c7b5f` | satu commit docs-only dengan critical finding unik; conflict add/add diselesaikan tanpa menimpa closure report |
| Merge update base `origin/main` | `7a100a2` | menjaga lane tetap berbasis `origin/main` current sebelum inventory final; tidak menambah perubahan production pada diff lane |
| Port identity branches | — | tidak ada; fully superseded/rejected-by-spec |
| Port ops readiness branch | — | tidak ada; fully superseded |
| Port scale harness local commit | — | tidak ada; mixed implementation/tests/docs dan superseded semantically, tidak zero-risk |

Files yang berubah oleh integration lane sebelum dokumen inventory ini:

```text
M docs/reviews/README.md
M docs/reviews/adversarial-review-round14-2026-12.md
A docs/reviews/adversarial-review-round14-key-substitution-2026-12.md
M docs/reviews/adversarial-review-round6-2026-12.md
```

Tidak ada file `src/`, `tests/`, `scripts/`, `package.json`, schema, atau runtime configuration yang diubah oleh lane ini.

## 10. Rekomendasi operasional akhir

Catatan teknis: “safe to delete” di dokumen ini adalah **content-equivalence verdict**, bukan jaminan ancestry. Branch yang diintegrasikan manual/cherry-pick umumnya tetap ditolak oleh `git branch -d` karena tip aslinya bukan ancestor `main`. Force-delete hanya boleh dilakukan owner/maintainer setelah evidence di dokumen ini dan laporan pendukung dibaca; lane ini tidak menjalankan deletion apa pun.

### Delete safe setelah owner/maintainer review

- `feat/identity-recovery-complete` local+remote — seluruh patch duplicate/exact dan blob final sama dengan `main`.
- `feat/identity-recovery-task14` local+remote — empat fix superseded; satu-satunya unique work rejected oleh merged recovery runbook/spec.
- `docs/operations-readiness-final` local+remote — cumulative content sudah integrated dan forward-updated.
- `origin/fix/r4-scale-harness` — remote tip `d4dccda` sudah ancestor `origin/main`.

### Archive dulu, jangan delete otomatis

- local `fix/r4-scale-harness` — karena satu-satunya ref ke alternate combined implementation `293a6ad`. Bukan merge candidate, tetapi simpan sebagai arsip sampai owner memutuskan residual configurable-concurrency/docs ideas.

### Delete hanya setelah lane ini merged/owner review

- `docs/adversarial-review-round6` — isi sudah cherry-picked ke lane ini sebagai `52ef38a`.
- `audit/adversarial-round14` — isi sudah merged ke lane ini sebagai `99c7b5f` dan dipreservasi dalam companion document.

**Tidak ada branch yang dihapus oleh lane ini.**

## 11. Follow-up di luar scope lane

1. **Critical security implementation:** F1 key-substitution memerlukan lane implementasi baru dengan TDD/security review: recompute fingerprint dari `public_key_pem`, bind ke trusted fingerprint custody, dan regression test adversarial substitusi PEM. Lane ini sengaja tidak menyentuh `src/`.
2. **Runbook exact-money:** regenerate production migration runbook untuk implementation target current; runbook masih pinned `0102aad` dan matrix `em6=23`.
3. **Scale harness docs/concurrency decision:** bila owner menginginkan configurable concurrency atau README harness yang lebih akurat, buat lane docs/harness baru. Jangan cherry-pick `293a6ad` apa adanya.

## 12. Verifikasi lane

Command final di worktree lane:

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
git diff --check
```

Hasil:

- `npm ci --ignore-scripts --no-audit --no-fund`: exit 0, `added 27 packages` pada install final setelah merge base `e44ca7e`.
- `npm run verify`: exit 0. Chain mencakup `npm run typecheck`, `npm run check:exact-money-static`, lalu `npm test`.
- TypeScript `tsc --noEmit`: pass.
- `check:exact-money-static`: pass dengan output baselined-debt warnings yang sudah ada; tidak ada violation baru yang menghentikan gate.
- Node test summary: **1671 pass / 0 fail / 0 cancelled / 0 skipped**, duration `66099.4059ms`.
- `git diff --check` dan final staged `git diff --cached --check`: pass, no whitespace/conflict-marker error.

Tidak ada flaky failure pada run final ini.
